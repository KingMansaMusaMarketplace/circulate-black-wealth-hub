REVOKE EXECUTE ON FUNCTION public.hc_pilot_rcm_patient_ok(uuid, uuid) FROM authenticated;
CREATE INDEX IF NOT EXISTS hc_pilot_eligibility_checks_patient_idx ON public.hc_pilot_eligibility_checks(patient_id);
CREATE INDEX IF NOT EXISTS hc_pilot_prior_auths_patient_idx ON public.hc_pilot_prior_auths(patient_id);