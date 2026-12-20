-- 1. Deposits: hosts may only file claim details; status and money stay with admins / server.
CREATE OR REPLACE FUNCTION public.guard_security_deposit_host_cols()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public._is_admin_or_service() THEN RETURN NEW; END IF;
  NEW.id := OLD.id;
  NEW.booking_id := OLD.booking_id;
  NEW.property_id := OLD.property_id;
  NEW.guest_id := OLD.guest_id;
  NEW.host_id := OLD.host_id;
  NEW.deposit_amount := OLD.deposit_amount;
  NEW.amount_held := OLD.amount_held;
  NEW.amount_deducted := OLD.amount_deducted;
  NEW.amount_refunded := OLD.amount_refunded;
  NEW.status := OLD.status;
  NEW.stripe_payment_intent_id := OLD.stripe_payment_intent_id;
  NEW.stripe_charge_id := OLD.stripe_charge_id;
  NEW.claim_reviewed_at := OLD.claim_reviewed_at;
  NEW.claim_reviewed_by := OLD.claim_reviewed_by;
  NEW.dispute_reason := OLD.dispute_reason;
  NEW.dispute_submitted_at := OLD.dispute_submitted_at;
  NEW.dispute_resolved_at := OLD.dispute_resolved_at;
  NEW.held_at := OLD.held_at;
  NEW.released_at := OLD.released_at;
  NEW.created_at := OLD.created_at;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS zz_guard_security_deposit_host_cols ON public.security_deposit_holds;
CREATE TRIGGER zz_guard_security_deposit_host_cols
  BEFORE UPDATE ON public.security_deposit_holds
  FOR EACH ROW EXECUTE FUNCTION public.guard_security_deposit_host_cols();

DROP POLICY IF EXISTS "Hosts can update deposits for claims" ON public.security_deposit_holds;
CREATE POLICY "Hosts can update deposits for claims" ON public.security_deposit_holds
  FOR UPDATE TO authenticated
  USING (host_id = auth.uid()) WITH CHECK (host_id = auth.uid());

-- 2. Rides: a rider-created ride always starts as a plain request with no money or driver fields.
CREATE OR REPLACE FUNCTION public.guard_noir_rides_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public._is_admin_or_service() THEN RETURN NEW; END IF;
  NEW.status := 'requested';
  NEW.requested_at := now();
  NEW.driver_id := NULL;
  NEW.actual_fare := NULL;
  NEW.platform_fee := NULL;
  NEW.driver_payout := NULL;
  NEW.payment_intent_id := NULL;
  NEW.accepted_at := NULL;
  NEW.pickup_at := NULL;
  NEW.dropoff_at := NULL;
  NEW.cancelled_at := NULL;
  NEW.cancellation_reason := NULL;
  NEW.rider_rating := NULL;
  NEW.driver_rating := NULL;
  NEW.refund_amount := NULL;
  NEW.refund_status := NULL;
  NEW.refund_id := NULL;
  NEW.refunded_at := NULL;
  NEW.refund_reason := NULL;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS zz_guard_noir_rides_insert ON public.noir_rides;
CREATE TRIGGER zz_guard_noir_rides_insert
  BEFORE INSERT ON public.noir_rides
  FOR EACH ROW EXECUTE FUNCTION public.guard_noir_rides_insert();

-- 3. Clinical portal: only link accounts whose email address is confirmed.
CREATE OR REPLACE FUNCTION public.hc_pilot_portal_invite(_patient uuid, _email text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c uuid; isreal boolean; target uuid; e text := lower(trim(coalesce(_email, '')));
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT clinic_id, is_real INTO c, isreal FROM public.hc_pilot_patients WHERE id = _patient;
  IF c IS NULL OR NOT public.hc_has_clinic_role(c, ARRAY['owner','doctor','nurse','front_desk']) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF coalesce(isreal, false) THEN RAISE EXCEPTION 'The patient portal is for test patients only until go-live review'; END IF;
  IF e !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' OR length(e) > 254 THEN RAISE EXCEPTION 'Enter a valid email address'; END IF;
  SELECT id INTO target FROM auth.users
   WHERE lower(email) = e AND email_confirmed_at IS NOT NULL
   LIMIT 1;
  IF target IS NULL THEN RETURN 'not_found'; END IF;
  INSERT INTO public.hc_pilot_portal_links(clinic_id, patient_id, user_id, email, invited_by)
  VALUES (c, _patient, target, e, auth.uid())
  ON CONFLICT (patient_id, user_id) DO UPDATE SET active = true, revoked_at = NULL, invited_by = EXCLUDED.invited_by;
  INSERT INTO public.hc_pilot_audit(clinic_id, patient_id, actor, actor_email, action)
  VALUES (c, _patient, auth.uid(), nullif(auth.jwt() ->> 'email', ''), 'portal_invited');
  RETURN 'linked';
END $function$;

-- 4. Claim links: reviewers stay inside their assigned letter range.
CREATE OR REPLACE FUNCTION public.generate_claim_token(lead_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE new_token TEXT; _range text; _name text; _found boolean;
BEGIN
  IF coalesce(auth.role(),'') <> 'service_role' THEN
    IF NOT public.can_review_businesses() THEN
      RAISE EXCEPTION 'Not allowed to create claim links' USING ERRCODE = '42501';
    END IF;
    IF NOT public.is_admin_secure() THEN
      SELECT r.name_range INTO _range FROM public.reviewer_letter_ranges r WHERE r.user_id = auth.uid();
      IF _range IS NULL OR _range NOT IN ('ah','ip','qz') THEN
        RAISE EXCEPTION 'No review range is assigned to you yet. Ask an administrator to assign one.' USING ERRCODE = '42501';
      END IF;
      SELECT true, l.business_name INTO _found, _name
        FROM public.b2b_external_leads l WHERE l.id = generate_claim_token.lead_id;
      IF NOT coalesce(_found, false) OR NOT public._review_range_match(_name, _range) THEN
        RAISE EXCEPTION 'This listing belongs to another reviewer''s letters' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;
  new_token := encode(extensions.gen_random_bytes(32), 'hex');
  UPDATE public.b2b_external_leads l
  SET claim_token = new_token, claim_token_expires_at = now() + interval '7 days', claim_status = 'pending'
  WHERE l.id = generate_claim_token.lead_id;
  RETURN new_token;
END; $function$;

-- 5. Ambassador marketing materials: active sales agents and admins only.
DROP POLICY IF EXISTS "Marketing materials are viewable by authenticated users" ON public.ambassador_marketing_materials;
CREATE POLICY "Marketing materials are viewable by agents and admins" ON public.ambassador_marketing_materials
  FOR SELECT TO authenticated
  USING (is_active = true AND (public.is_admin_secure() OR EXISTS (
    SELECT 1 FROM public.sales_agents sa
    WHERE sa.user_id = auth.uid() AND COALESCE(sa.is_active, false))));

-- 6. Contact messages: one owner notification per saved message.
ALTER TABLE public.business_contact_requests ADD COLUMN IF NOT EXISTS owner_notified_at timestamptz;