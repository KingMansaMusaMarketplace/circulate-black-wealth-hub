CREATE OR REPLACE FUNCTION public.guard_revoked_api_key() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS NULL AND NOT public.is_privileged_writer() THEN RAISE EXCEPTION 'Revoked keys cannot be reactivated' USING ERRCODE='42501'; END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.guard_revoked_api_key() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_revoked_api_key BEFORE UPDATE ON public.api_keys FOR EACH ROW EXECUTE FUNCTION public.guard_revoked_api_key();
CREATE OR REPLACE FUNCTION public.hc_add_member(_clinic uuid, _email text, _role text DEFAULT 'doctor') RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE target uuid; saved uuid; BEGIN
IF NOT public.hc_is_owner(_clinic) THEN RAISE EXCEPTION 'Only the clinic owner can add team members'; END IF;
IF _role IS NULL OR _role NOT IN ('doctor','nurse','front_desk','biller') THEN RAISE EXCEPTION 'Role must be doctor, nurse, front desk or biller'; END IF;
SELECT id INTO target FROM auth.users WHERE lower(email)=lower(trim(_email)) AND email_confirmed_at IS NOT NULL LIMIT 1;
IF target IS NULL THEN RETURN 'not_found'; END IF;
IF target=auth.uid() OR EXISTS(SELECT 1 FROM public.hc_clinics WHERE id=_clinic AND created_by=target) OR EXISTS(SELECT 1 FROM public.hc_members WHERE clinic_id=_clinic AND user_id=target AND role='owner') THEN RAISE EXCEPTION 'Clinic ownership cannot be changed by adding a team member'; END IF;
INSERT INTO public.hc_members(clinic_id,user_id,role,email) VALUES (_clinic,target,_role,lower(trim(_email))) ON CONFLICT(clinic_id,user_id) DO UPDATE SET role=EXCLUDED.role WHERE hc_members.role <> 'owner' RETURNING id INTO saved;
IF saved IS NULL THEN RAISE EXCEPTION 'Clinic ownership cannot be changed by adding a team member'; END IF; RETURN 'added'; END $$;
CREATE OR REPLACE FUNCTION public.claim_email_unsubscribe(p_email text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
IF p_email IS NULL OR p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RETURN jsonb_build_object('success',false,'error','Invalid email'); END IF;
IF coalesce(auth.role(),'') <> 'service_role' AND NOT EXISTS(SELECT 1 FROM auth.users WHERE id=auth.uid() AND email_confirmed_at IS NOT NULL AND lower(email)=lower(trim(p_email))) THEN RETURN jsonb_build_object('success',false,'error','Use the unsubscribe link in your email, or sign in with this confirmed address.'); END IF;
INSERT INTO public.claim_email_optouts(email,reason) VALUES(lower(trim(p_email)),'one_click_unsubscribe') ON CONFLICT(email) DO NOTHING; RETURN jsonb_build_object('success',true); END $$;
CREATE OR REPLACE FUNCTION public.qr_plan_limit(p_tier text) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT CASE WHEN p_tier IN ('business_starter','business_starter_annual') THEN 5 WHEN p_tier IN ('business','business_annual') THEN 25 ELSE -1 END $$;
REVOKE ALL ON FUNCTION public.qr_plan_limit(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.qr_plan_limit(text) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.enforce_qr_plan_limit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE owner uuid; tier text; cap integer; used integer; BEGIN
IF TG_OP='UPDATE' AND NEW.business_id IS NOT DISTINCT FROM OLD.business_id THEN RETURN NEW; END IF;
SELECT owner_id INTO owner FROM public.businesses WHERE id=NEW.business_id FOR UPDATE;
SELECT subscription_tier::text INTO tier FROM public.profiles WHERE id=owner;
cap := public.qr_plan_limit(tier);
IF cap >= 0 THEN SELECT count(*) INTO used FROM public.qr_codes WHERE business_id=NEW.business_id AND id IS DISTINCT FROM NEW.id;
IF used >= cap THEN RAISE EXCEPTION 'QR code plan limit reached (%)',cap USING ERRCODE='23514'; END IF; END IF;
RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.enforce_qr_plan_limit() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER enforce_qr_plan_limit BEFORE INSERT OR UPDATE OF business_id ON public.qr_codes FOR EACH ROW EXECUTE FUNCTION public.enforce_qr_plan_limit();
DO $$ BEGIN
IF public.qr_plan_limit('business_starter') <> 5 OR public.qr_plan_limit('business_starter_annual') <> 5 THEN RAISE EXCEPTION 'Starter limit regression'; END IF;
IF public.qr_plan_limit('business') <> 25 OR public.qr_plan_limit('business_annual') <> 25 THEN RAISE EXCEPTION 'Business limit regression'; END IF;
IF public.qr_plan_limit('business_multi_location') <> -1 OR public.qr_plan_limit('business_multi_location_annual') <> -1 OR public.qr_plan_limit('enterprise') <> -1 THEN RAISE EXCEPTION 'Unlimited limit regression'; END IF;
IF (public.claim_email_unsubscribe('security-review@example.invalid')->>'success')::boolean THEN RAISE EXCEPTION 'Unverified unsubscribe regression'; END IF;
END $$;