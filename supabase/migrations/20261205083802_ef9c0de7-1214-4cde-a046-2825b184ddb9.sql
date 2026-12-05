REVOKE EXECUTE ON FUNCTION public._beta_caller_ok(text, uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public._beta_caller_ok(text, uuid) TO service_role;