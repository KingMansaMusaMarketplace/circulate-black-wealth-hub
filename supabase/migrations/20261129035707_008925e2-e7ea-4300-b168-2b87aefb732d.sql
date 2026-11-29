CREATE TABLE public.hc_pilot_claim_postings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL,
  claim_id uuid NOT NULL REFERENCES public.hc_pilot_claims(id),
  kind text NOT NULL,
  line_index int,
  amount_cents bigint NOT NULL,
  note text,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hc_pilot_claim_postings_claim_idx ON public.hc_pilot_claim_postings(claim_id);
GRANT SELECT, INSERT ON public.hc_pilot_claim_postings TO authenticated;
GRANT ALL ON public.hc_pilot_claim_postings TO service_role;
ALTER TABLE public.hc_pilot_claim_postings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Doctors and billers read postings" ON public.hc_pilot_claim_postings FOR SELECT TO authenticated
  USING (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor','biller']));
CREATE POLICY "Doctors and billers add postings" ON public.hc_pilot_claim_postings FOR INSERT TO authenticated
  WITH CHECK (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor','biller']) AND created_by = auth.uid());

CREATE OR REPLACE FUNCTION public.hc_pilot_claim_postings_validate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c record; is_real boolean; posted bigint;
BEGIN
  SELECT * INTO c FROM public.hc_pilot_claims WHERE id = NEW.claim_id;
  IF NOT FOUND OR c.clinic_id <> NEW.clinic_id THEN RAISE EXCEPTION 'Claim not found in this clinic'; END IF;
  SELECT p.is_real INTO is_real FROM public.hc_pilot_patients p WHERE p.id = c.patient_id;
  IF coalesce(is_real, true) THEN RAISE EXCEPTION 'Payment posting is for made-up test patients only'; END IF;
  IF c.status NOT IN ('practice_submitted','practice_paid','practice_denied') THEN RAISE EXCEPTION 'Post payments only after the claim is marked sent'; END IF;
  IF NEW.kind NOT IN ('insurer_payment','write_off','patient_payment','patient_responsibility') THEN RAISE EXCEPTION 'Unknown entry type'; END IF;
  IF NEW.amount_cents < 1 OR NEW.amount_cents > 10000000 THEN RAISE EXCEPTION 'Amount must be between $0.01 and $100,000'; END IF;
  IF NEW.line_index IS NOT NULL AND (NEW.line_index < 0 OR NEW.line_index >= coalesce(jsonb_array_length(c.lines), 0)) THEN RAISE EXCEPTION 'Charge line not on this claim'; END IF;
  IF NEW.note IS NOT NULL AND (length(NEW.note) > 200 OR NEW.note ~ '\d{3}-\d{2}-\d{4}') THEN RAISE EXCEPTION 'Note must be 200 characters or less with no Social Security numbers'; END IF;
  IF NEW.kind IN ('insurer_payment','write_off','patient_responsibility') THEN
    SELECT coalesce(sum(amount_cents),0) INTO posted FROM public.hc_pilot_claim_postings
      WHERE claim_id = NEW.claim_id AND kind IN ('insurer_payment','write_off','patient_responsibility');
    IF posted + NEW.amount_cents > coalesce(c.total_cents,0) THEN RAISE EXCEPTION 'Entries would exceed the claim total'; END IF;
  END IF;
  NEW.created_by := auth.uid(); NEW.created_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER hc_pilot_claim_postings_validate BEFORE INSERT ON public.hc_pilot_claim_postings
  FOR EACH ROW EXECUTE FUNCTION public.hc_pilot_claim_postings_validate();
REVOKE EXECUTE ON FUNCTION public.hc_pilot_claim_postings_validate() FROM PUBLIC, anon, authenticated;