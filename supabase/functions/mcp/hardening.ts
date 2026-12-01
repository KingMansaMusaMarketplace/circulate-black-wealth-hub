// Security wrapper around the SDK MCP handler (owned by us, not generated).
// - Limits browser CORS to 1325.AI's own sites (server-to-server MCP clients send no Origin and are unaffected).
// - Adds X-Content-Type-Options: nosniff to every response.
// - Adds a scope hint to 401 Bearer challenges. Supabase access tokens carry no OAuth
//   scopes, so this is a hint only; the SDK must NOT enforce requiredScopes.

export const ALLOWED_ORIGINS = new Set([
  "https://1325.ai",
  "https://www.1325.ai",
  "https://health.1325.ai",
  "https://circulate-black-wealth-hub.lovable.app",
  "https://id-preview--e4235560-3b6b-4780-b91c-854366c7682f.lovable.app",
]);

export const SCOPE_HINT = "openid email profile";

export function harden(handler: (req: Request) => Response | Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    const origin = req.headers.get("Origin");
    const trusted = origin !== null && ALLOWED_ORIGINS.has(origin);

    if (req.method === "OPTIONS" && origin !== null && !trusted) {
      return new Response(null, {
        status: 403,
        headers: { "X-Content-Type-Options": "nosniff", Vary: "Origin" },
      });
    }

    const res = await handler(req);
    const out = new Response(res.body, res);
    const h = out.headers;

    h.set("X-Content-Type-Options", "nosniff");
    h.append("Vary", "Origin");
    if (trusted) h.set("Access-Control-Allow-Origin", origin!);
    else h.delete("Access-Control-Allow-Origin");

    const challenge = h.get("WWW-Authenticate");
    if (challenge && challenge.startsWith("Bearer") && !/\bscope=/.test(challenge)) {
      h.set("WWW-Authenticate", `${challenge}, scope="${SCOPE_HINT}"`);
    }
    return out;
  };
}
