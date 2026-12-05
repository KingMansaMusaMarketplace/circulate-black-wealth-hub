
-- 1) Suspended administrators can no longer change platform settings
CREATE OR REPLACE FUNCTION public.is_active_admin(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(_user_id, 'admin'::app_role)
     AND NOT EXISTS (
       SELECT 1 FROM public.account_suspensions s
       WHERE s.user_id = _user_id AND s.is_active = true AND s.lifted_at IS NULL
         AND (s.expires_at IS NULL OR s.expires_at > now())
     )
$$;
REVOKE EXECUTE ON FUNCTION public.is_active_admin(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_active_admin(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Admins can manage settings" ON public.system_settings;
CREATE POLICY "Admins can manage settings" ON public.system_settings
  FOR ALL TO authenticated
  USING (public.is_active_admin(auth.uid()))
  WITH CHECK (public.is_active_admin(auth.uid()));

-- 2) One-time verification key for each public business submission
ALTER TABLE public.business_submissions ADD COLUMN IF NOT EXISTS verify_key_hash text;

DROP FUNCTION IF EXISTS public.submit_business(text,text,text,text,text,text,text,text,text);
CREATE OR REPLACE FUNCTION public.submit_business(p_business_name text, p_website text, p_email text, p_phone text, p_owner_name text, p_city text, p_state text, p_category text, p_user_agent text DEFAULT NULL::text, p_verify_key text DEFAULT NULL::text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_id uuid;
BEGIN
  IF length(coalesce(p_business_name,'')) < 2 OR length(p_business_name) > 200 THEN RAISE EXCEPTION 'Invalid business name'; END IF;
  IF length(coalesce(p_website,'')) < 4 OR length(p_website) > 500 THEN RAISE EXCEPTION 'Invalid website'; END IF;
  IF length(coalesce(p_email,'')) < 5 OR length(p_email) > 255 THEN RAISE EXCEPTION 'Invalid email'; END IF;
  IF length(coalesce(p_phone,'')) < 7 OR length(p_phone) > 30 THEN RAISE EXCEPTION 'Invalid phone'; END IF;
  IF length(coalesce(p_owner_name,'')) < 2 OR length(p_owner_name) > 200 THEN RAISE EXCEPTION 'Invalid owner name'; END IF;
  IF length(coalesce(p_category,'')) < 1 THEN RAISE EXCEPTION 'Category required'; END IF;
  IF p_verify_key IS NOT NULL AND (length(p_verify_key) < 32 OR length(p_verify_key) > 128) THEN RAISE EXCEPTION 'Invalid key'; END IF;

  INSERT INTO public.business_submissions (
    business_name, website, email, phone, owner_name, city, state, category,
    attests_ownership, attests_black_owned, submitter_user_agent, verify_key_hash
  ) VALUES (
    trim(p_business_name), trim(p_website), trim(p_email), trim(p_phone),
    trim(p_owner_name), trim(p_city), trim(p_state), trim(p_category),
    true, true, left(coalesce(p_user_agent,''), 500),
    CASE WHEN p_verify_key IS NULL THEN NULL ELSE encode(extensions.digest(p_verify_key, 'sha256'), 'hex') END
  )
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;
GRANT EXECUTE ON FUNCTION public.submit_business(text,text,text,text,text,text,text,text,text,text) TO anon, authenticated, service_role;

-- 3) Newsletter welcome email can be sent only once per subscription
ALTER TABLE public.email_subscriptions ADD COLUMN IF NOT EXISTS welcome_sent_at timestamptz;
