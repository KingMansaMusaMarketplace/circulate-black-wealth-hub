# MCP function
- supabase/functions/mcp/index.ts is project-owned (generator banner removed) so hardening.ts can wrap it: trusted-origin CORS, nosniff and a 401 scope hint, which the SDK cannot configure. After MCP tool changes, regenerate by restoring the banner, then re-add the harden() wrapper; never set requiredScopes (Supabase tokens have no scopes).
