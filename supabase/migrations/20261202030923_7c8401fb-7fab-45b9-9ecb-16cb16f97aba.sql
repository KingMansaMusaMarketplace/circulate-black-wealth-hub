DO $migration$
DECLARE f record; args text; arg_names text; result_type text;
BEGIN
 FOR f IN SELECT p.oid,p.proname,p.proargnames,p.pronargs,pg_get_function_identity_arguments(p.oid) identity_args FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('hc_pilot_work_queue','hc_pilot_assign_work','hc_pilot_publish_slot','hc_pilot_withdraw_slot','hc_pilot_portal_slots','hc_pilot_waitlist_action','hc_pilot_portal_providers','hc_pilot_book_slot','hc_pilot_portal_cancel','hc_pilot_submit_checkin','hc_pilot_review_checkin') LOOP
 args:=pg_get_function_arguments(f.oid); result_type:=pg_get_function_result(f.oid);
 SELECT string_agg(quote_ident(v),',' ORDER BY ord) INTO arg_names FROM unnest(f.proargnames[1:f.pronargs]) WITH ORDINALITY AS a(v,ord);
 EXECUTE format('ALTER FUNCTION public.%I(%s) SET SCHEMA clinical_private',f.proname,f.identity_args);
 EXECUTE format('REVOKE ALL ON FUNCTION clinical_private.%I(%s) FROM PUBLIC,anon',f.proname,f.identity_args);
 EXECUTE format('GRANT EXECUTE ON FUNCTION clinical_private.%I(%s) TO authenticated,service_role',f.proname,f.identity_args);
 EXECUTE format('CREATE FUNCTION public.%I(%s) RETURNS %s LANGUAGE sql SECURITY INVOKER SET search_path=public AS %L',f.proname,args,result_type,'SELECT * FROM clinical_private.'||quote_ident(f.proname)||'('||arg_names||')');
 EXECUTE format('REVOKE ALL ON FUNCTION public.%I(%s) FROM PUBLIC,anon',f.proname,f.identity_args);
 EXECUTE format('GRANT EXECUTE ON FUNCTION public.%I(%s) TO authenticated,service_role',f.proname,f.identity_args);
 END LOOP;
END $migration$;

CREATE OR REPLACE FUNCTION public.hc_pilot_book_slot(_patient uuid,_slot uuid,_move uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF _move IS NOT NULL THEN RAISE EXCEPTION 'Move appointments using the version-checked move action'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('hc_pilot_patient_booking:'||_patient::text));
 RETURN clinical_private.hc_pilot_book_slot(_patient,_slot,NULL);
END $$;

CREATE OR REPLACE FUNCTION clinical_private.hc_pilot_move_slot(_patient uuid,_slot uuid,_move uuid,_expected timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.hc_pilot_appointments; s public.hc_pilot_booking_slots;
BEGIN
 IF NOT public.hc_portal_patient(_patient) THEN RAISE EXCEPTION 'Approved linked tester access required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('hc_pilot_patient_booking:'||_patient::text));
 SELECT * INTO s FROM public.hc_pilot_booking_slots WHERE id=_slot;
 IF s.id IS NULL THEN RAISE EXCEPTION 'Slot unavailable'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('hc_pilot_appt:'||s.provider_id::text));
 SELECT * INTO a FROM public.hc_pilot_appointments WHERE id=_move AND patient_id=_patient FOR UPDATE;
 IF a.id IS NULL OR a.updated_at IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'Appointment changed; refresh before moving'; END IF;
 RETURN clinical_private.hc_pilot_book_slot(_patient,_slot,_move);
END $$;
REVOKE ALL ON FUNCTION clinical_private.hc_pilot_move_slot(uuid,uuid,uuid,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION clinical_private.hc_pilot_move_slot(uuid,uuid,uuid,timestamptz) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.hc_pilot_move_slot(_patient uuid,_slot uuid,_move uuid,_expected timestamptz)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=public AS $$ SELECT clinical_private.hc_pilot_move_slot(_patient,_slot,_move,_expected) $$;
REVOKE ALL ON FUNCTION public.hc_pilot_move_slot(uuid,uuid,uuid,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hc_pilot_move_slot(uuid,uuid,uuid,timestamptz) TO authenticated,service_role;