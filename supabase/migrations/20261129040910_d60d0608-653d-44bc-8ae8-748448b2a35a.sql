CREATE TABLE public.hc_pilot_eligibility_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL,
  patient_id uuid NOT NULL REFERENCES public.hc_pilot_patients(id),
  payer_name text NOT NULL,
  plan_active boolean NOT NULL,
  copay_cents bigint,
  deductible_left_cents bigint,
  method text NOT NULL,
  reference text,
  note text,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.hc_pilot_eligibility_checks(clinic_id, patient_id);
GRANT SELECT, INSERT ON public.hc_pilot_eligibility_checks TO authenticated;
GRANT ALL ON public.hc_pilot_eligibility_checks TO service_role;
ALTER TABLE public.hc_pilot_eligibility_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Billing staff read eligibility" ON public.hc_pilot_eligibility_checks FOR SELECT TO authenticated
  USING (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor','biller']));
CREATE POLICY "Billing staff add eligibility" ON public.hc_pilot_eligibility_checks FOR INSERT TO authenticated
  WITH CHECK (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor','biller']) AND created_by = auth.uid());

CREATE TABLE public.hc_pilot_prior_auths (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL,
  patient_id uuid NOT NULL REFERENCES public.hc_pilot_patients(id),
  payer_name text NOT NULL,
  service text NOT NULL,
  code text,
  status text NOT NULL DEFAULT 'requested',
  auth_number text,
  needed_by date,
  valid_through date,
  note text,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.hc_pilot_prior_auths(clinic_id, status);
GRANT SELECT, INSERT, UPDATE ON public.hc_pilot_prior_auths TO authenticated;
GRANT ALL ON public.hc_pilot_prior_auths TO service_role;
ALTER TABLE public.hc_pilot_prior_auths ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Billing staff read prior auths" ON public.hc_pilot_prior_auths FOR SELECT TO authenticated
  USING (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor','biller']));
CREATE POLICY "Billing staff add prior auths" ON public.hc_pilot_prior_auths FOR INSERT TO authenticated
  WITH CHECK (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor','biller']) AND created_by = auth.uid());
CREATE POLICY "Billing staff update prior auths" ON public.hc_pilot_prior_auths FOR UPDATE TO authenticated
  USING (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor','biller']))
  WITH CHECK (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor','biller']));

CREATE OR REPLACE FUNCTION public.hc_pilot_rcm_text_ok(VARIADIC t text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT NOT EXISTS (SELECT 1 FROM unnest(t) x WHERE x IS NOT NULL AND (length(x) > 200 OR x ~ '\d{3}-\d{2}-\d{4}'))
$$;

CREATE OR REPLACE FUNCTION public.hc_pilot_rcm_patient_ok(_clinic uuid, _patient uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.hc_pilot_patients p WHERE p.id = _patient AND p.clinic_id = _clinic AND NOT coalesce(p.is_real, true))
$$;
REVOKE EXECUTE ON FUNCTION public.hc_pilot_rcm_patient_ok(uuid, uuid) FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.hc_pilot_eligibility_validate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.hc_pilot_rcm_patient_ok(NEW.clinic_id, NEW.patient_id) THEN RAISE EXCEPTION 'Insurance checks are for made-up test patients in this clinic only'; END IF;
  IF length(trim(NEW.payer_name)) < 2 OR NEW.method NOT IN ('phone','payer_website','card_on_file') THEN RAISE EXCEPTION 'Payer and check method are required'; END IF;
  IF coalesce(NEW.copay_cents,0) NOT BETWEEN 0 AND 10000000 OR coalesce(NEW.deductible_left_cents,0) NOT BETWEEN 0 AND 10000000 THEN RAISE EXCEPTION 'Amounts must be between $0 and $100,000'; END IF;
  IF NOT public.hc_pilot_rcm_text_ok(NEW.payer_name, NEW.reference, NEW.note) THEN RAISE EXCEPTION 'Text must be 200 characters or less with no Social Security numbers'; END IF;
  NEW.created_by := auth.uid(); NEW.created_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER hc_pilot_eligibility_validate BEFORE INSERT ON public.hc_pilot_eligibility_checks
  FOR EACH ROW EXECUTE FUNCTION public.hc_pilot_eligibility_validate();

CREATE OR REPLACE FUNCTION public.hc_pilot_prior_auths_validate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT public.hc_pilot_rcm_patient_ok(NEW.clinic_id, NEW.patient_id) THEN RAISE EXCEPTION 'Prior authorizations are for made-up test patients in this clinic only'; END IF;
    IF NEW.status <> 'requested' THEN RAISE EXCEPTION 'New requests start as requested'; END IF;
    NEW.created_by := auth.uid(); NEW.created_at := now();
  ELSE
    IF NEW.clinic_id <> OLD.clinic_id OR NEW.patient_id <> OLD.patient_id OR NEW.created_by <> OLD.created_by OR NEW.created_at <> OLD.created_at
       OR NEW.payer_name <> OLD.payer_name OR NEW.service <> OLD.service OR NEW.code IS DISTINCT FROM OLD.code THEN
      RAISE EXCEPTION 'Only status, authorization number, dates and note can change';
    END IF;
    IF OLD.status IN ('denied','expired') THEN RAISE EXCEPTION 'This request is closed'; END IF;
    IF NOT ((OLD.status = 'requested' AND NEW.status IN ('requested','approved','denied'))
         OR (OLD.status = 'approved' AND NEW.status IN ('approved','expired'))) THEN
      RAISE EXCEPTION 'That status change is not allowed';
    END IF;
  END IF;
  IF length(trim(NEW.payer_name)) < 2 OR length(trim(NEW.service)) < 2 THEN RAISE EXCEPTION 'Payer and service are required'; END IF;
  IF NEW.status = 'approved' AND length(trim(coalesce(NEW.auth_number,''))) < 2 THEN RAISE EXCEPTION 'Approved requests need the authorization number'; END IF;
  IF NOT public.hc_pilot_rcm_text_ok(NEW.payer_name, NEW.service, NEW.code, NEW.auth_number, NEW.note) THEN RAISE EXCEPTION 'Text must be 200 characters or less with no Social Security numbers'; END IF;
  NEW.updated_by := auth.uid(); NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER hc_pilot_prior_auths_validate BEFORE INSERT OR UPDATE ON public.hc_pilot_prior_auths
  FOR EACH ROW EXECUTE FUNCTION public.hc_pilot_prior_auths_validate();
REVOKE EXECUTE ON FUNCTION public.hc_pilot_eligibility_validate(), public.hc_pilot_prior_auths_validate() FROM PUBLIC, anon, authenticated;