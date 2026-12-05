CREATE OR REPLACE FUNCTION public._beta_caller_ok(p_email text, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN coalesce(auth.role(), '') = 'service_role' THEN true
    ELSE auth.uid() IS NOT NULL
      AND auth.uid() = p_user_id
      AND EXISTS (
        SELECT 1 FROM auth.users u
        WHERE u.id = p_user_id
          AND lower(u.email) = lower(p_email)
          AND u.email_confirmed_at IS NOT NULL
      )
  END;
$function$;

CREATE OR REPLACE FUNCTION public.activate_beta_tester(p_email text, p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_tester_id uuid;
BEGIN
  IF NOT public._beta_caller_ok(p_email, p_user_id) THEN RETURN FALSE; END IF;
  SELECT id INTO v_tester_id FROM public.beta_testers
  WHERE lower(email) = lower(p_email) AND status = 'invited' AND user_id IS NULL
    AND (expiration_date IS NULL OR expiration_date > now())
  ORDER BY created_at ASC LIMIT 1;
  IF v_tester_id IS NULL THEN RETURN FALSE; END IF;
  UPDATE public.beta_testers SET user_id = p_user_id, status = 'active', signed_up_at = now(), updated_at = now()
  WHERE id = v_tester_id AND status = 'invited' AND user_id IS NULL AND lower(email) = lower(p_email)
  RETURNING id INTO v_tester_id;
  RETURN v_tester_id IS NOT NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.activate_beta_tester(p_email text, p_user_id text, p_beta_code text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_tester_id uuid;
BEGIN
  IF p_user_id IS NULL OR NOT public._beta_caller_ok(p_email, p_user_id::uuid) THEN RETURN FALSE; END IF;
  IF p_beta_code IS NOT NULL AND length(trim(p_beta_code)) > 0 THEN
    SELECT id INTO v_tester_id FROM public.beta_testers
    WHERE upper(beta_code) = upper(trim(p_beta_code)) AND lower(email) = lower(p_email)
      AND status = 'invited' AND user_id IS NULL
      AND (expiration_date IS NULL OR expiration_date > now())
    ORDER BY created_at ASC LIMIT 1;
  END IF;
  IF v_tester_id IS NULL THEN
    SELECT id INTO v_tester_id FROM public.beta_testers
    WHERE lower(email) = lower(p_email) AND status = 'invited' AND user_id IS NULL
      AND (expiration_date IS NULL OR expiration_date > now())
    ORDER BY created_at ASC LIMIT 1;
  END IF;
  IF v_tester_id IS NULL THEN RETURN FALSE; END IF;
  UPDATE public.beta_testers SET user_id = p_user_id::uuid, status = 'active', signed_up_at = now(), updated_at = now()
  WHERE id = v_tester_id AND status = 'invited' AND user_id IS NULL AND lower(email) = lower(p_email)
  RETURNING id INTO v_tester_id;
  RETURN v_tester_id IS NOT NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.activate_stays_beta_tester(p_email text, p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_tester_id uuid;
BEGIN
  IF NOT public._beta_caller_ok(p_email, p_user_id) THEN RETURN FALSE; END IF;
  SELECT id INTO v_tester_id FROM public.stays_beta_testers
  WHERE lower(email) = lower(p_email) AND status = 'invited' AND user_id IS NULL
    AND (expiration_date IS NULL OR expiration_date > now())
  ORDER BY created_at ASC LIMIT 1;
  IF v_tester_id IS NULL THEN RETURN FALSE; END IF;
  UPDATE public.stays_beta_testers SET user_id = p_user_id, status = 'active', signed_up_at = now(), updated_at = now()
  WHERE id = v_tester_id AND status = 'invited' AND user_id IS NULL AND lower(email) = lower(p_email)
  RETURNING id INTO v_tester_id;
  RETURN v_tester_id IS NOT NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public._beta_caller_ok(text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.activate_beta_tester(text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.activate_beta_tester(text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.activate_stays_beta_tester(text, uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public._beta_caller_ok(text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.activate_beta_tester(text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.activate_beta_tester(text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.activate_stays_beta_tester(text, uuid) TO authenticated, service_role;