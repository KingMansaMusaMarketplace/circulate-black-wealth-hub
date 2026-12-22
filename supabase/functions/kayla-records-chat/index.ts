import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { foldHistory } from "../_shared/safe-history.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { requireBusinessOwner, authErrorResponse } from "../_shared/auth-guard.ts";
import { fetchAIWithRetry, buildAgentBrandBlock } from "../_shared/kayla-brain.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version, x-csrf-token",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { question, businessId, conversationHistory } = await req.json();
    if (!question || !businessId) throw new Error("Missing question or businessId");

    // Verify caller owns this business (or is admin) before reading its documents
    const authResult = await requireBusinessOwner(req, businessId, corsHeaders);
    if (!authResult.authenticated) {
      return authErrorResponse(authResult, corsHeaders);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey) as any;

    // The document vault is part of Kayla Starter and higher; checked here, not only on the page.
    const { data: vaultOk } = await supabase.rpc("can_use_document_vault", { _user: authResult.userId });
    if (vaultOk !== true) {
      return new Response(JSON.stringify({ error: "The document vault needs a Kayla Starter plan or higher." }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY not configured");

    // Fetch all documents for context (for small collections, direct context is fine)
    const { data: documents } = await supabase
      .from("document_records")
      .select("id, file_name, document_type, extracted_fields, ocr_text, expiration_date, processing_status, created_at")
      .eq("business_id", businessId)
      .eq("processing_status", "completed")
      .order("created_at", { ascending: false })
      .limit(50);

    // Build document context
    const docContext = (documents || []).map((doc: any) => {
      const fields = doc.extracted_fields ? JSON.stringify(doc.extracted_fields) : "none";
      const expiry = doc.expiration_date ? `Expires: ${doc.expiration_date}` : "No expiration";
      return `[${doc.document_type || "unknown"}] ${doc.file_name}\n${expiry}\nExtracted fields: ${fields}\nContent preview: ${(doc.ocr_text || "").substring(0, 500)}`;
    }).join("\n---\n");

    const systemPrompt = `You are Kayla, an AI records management assistant for 1325.AI (also known as Mansa Musa Marketplace). Always lead with "1325.AI" as the primary product name; mention "Mansa Musa Marketplace" only as the parent/community brand when natural. You help business owners understand, find, and manage their business documents.

You have access to the following documents for this business:
${docContext || "No documents uploaded yet."}

Guidelines:
- Answer questions about document contents, expiration dates, compliance status
- Alert about upcoming expirations
- Help find specific information across documents
- Suggest what documents may be missing based on business type
- Never disclose proprietary technology details
- Be concise and actionable
- If no documents are available, guide the user to upload their first document`;

    const messages = [
      { role: "system" as const, content: systemPrompt + buildAgentBrandBlock() },
      // Caller history is folded into a labeled user-role transcript (no caller-authored assistant turns).
      ...foldHistory(conversationHistory, String(question), { maxTurns: 20 }),
    ];

    // Stream response
    const response = await fetchAIWithRetry("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3.7-flash",
        messages,
        stream: true,
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limited, please try again later." }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "Credits exhausted. Add funds in Settings > Workspace > Usage." }), {
          status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const t = await response.text();
      throw new Error(`AI gateway error ${response.status}: ${t}`);
    }

    return new Response(response.body, {
      headers: { ...corsHeaders, "Content-Type": "text/event-stream" },
    });
  } catch (error) {
    console.error("kayla-records-chat error:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? (error as Error).message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
