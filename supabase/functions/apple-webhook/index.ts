import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { handleAppleWebhook } from "../_shared/apple-webhook-handler.ts";

serve((req) => handleAppleWebhook(req, "Production"));
