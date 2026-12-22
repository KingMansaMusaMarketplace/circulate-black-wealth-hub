CREATE OR REPLACE FUNCTION public.is_savings_circle_member(p_circle_id uuid, p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM savings_circle_members
    WHERE circle_id = p_circle_id AND user_id = p_user_id AND status = 'active'
  );
$function$;

CREATE OR REPLACE FUNCTION public.qr_plan_limit(p_tier text)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ SELECT CASE WHEN p_tier = 'free' THEN 0 WHEN p_tier IN ('business_starter','business_starter_annual') THEN 5 WHEN p_tier IN ('business','business_annual') THEN 25 ELSE -1 END $function$;

CREATE OR REPLACE FUNCTION public.guard_non_bias_certification_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(), 'admin'::app_role) THEN RETURN NEW; END IF;
  NEW.status := CASE WHEN NEW.status = 'in_progress' THEN 'in_progress' ELSE 'not_started' END;
  NEW.training_module_1_completed := false;
  NEW.training_module_2_completed := false;
  NEW.training_module_3_completed := false;
  NEW.training_completed_at := NULL;
  NEW.pledge_accepted := false;
  NEW.pledge_accepted_at := NULL;
  NEW.pledge_text := NULL;
  NEW.certified_at := NULL;
  NEW.expires_at := NULL;
  RETURN NEW;
END; $function$;

REVOKE EXECUTE ON FUNCTION public.guard_non_bias_certification_insert() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_non_bias_certification_insert ON public.non_bias_certifications;
CREATE TRIGGER trg_guard_non_bias_certification_insert
  BEFORE INSERT ON public.non_bias_certifications
  FOR EACH ROW EXECUTE FUNCTION public.guard_non_bias_certification_insert();

ALTER TABLE public.business_invitations ADD COLUMN IF NOT EXISTS email_sent_at timestamptz;