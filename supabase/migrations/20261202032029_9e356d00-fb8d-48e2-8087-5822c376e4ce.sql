CREATE OR REPLACE FUNCTION clinical_private.hc_pilot_staff_slots(_clinic uuid)
RETURNS TABLE(id uuid,clinic_id uuid,provider_id uuid,starts_at timestamptz,duration_min integer,visit_type text,published boolean,appointment_id uuid,created_at timestamptz,updated_at timestamptz,offer_patient_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.hc_has_clinic_role(_clinic,ARRAY['owner','doctor','nurse','front_desk']) THEN RAISE EXCEPTION 'Scheduling staff only'; END IF;
 RETURN QUERY SELECT s.id,s.clinic_id,s.provider_id,s.starts_at,s.duration_min,s.visit_type,s.published,s.appointment_id,s.created_at,s.updated_at,
 CASE WHEN s.published AND s.starts_at>now() AND NOT EXISTS(SELECT 1 FROM public.hc_pilot_appointments a WHERE a.clinic_id=_clinic AND a.provider_id=s.provider_id AND a.status IN ('scheduled','checked_in') AND tstzrange(a.starts_at,a.starts_at+make_interval(mins=>a.duration_min),'[)') && tstzrange(s.starts_at,s.starts_at+make_interval(mins=>s.duration_min),'[)')) THEN public.hc_pilot_slot_first_waiter(s.id) END
 FROM public.hc_pilot_booking_slots s WHERE s.clinic_id=_clinic ORDER BY s.starts_at,s.id;
END $$;
REVOKE ALL ON FUNCTION clinical_private.hc_pilot_staff_slots(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION clinical_private.hc_pilot_staff_slots(uuid) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.hc_pilot_staff_slots(_clinic uuid)
RETURNS TABLE(id uuid,clinic_id uuid,provider_id uuid,starts_at timestamptz,duration_min integer,visit_type text,published boolean,appointment_id uuid,created_at timestamptz,updated_at timestamptz,offer_patient_id uuid)
LANGUAGE sql SECURITY INVOKER SET search_path=public AS $$ SELECT * FROM clinical_private.hc_pilot_staff_slots(_clinic) $$;
REVOKE ALL ON FUNCTION public.hc_pilot_staff_slots(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hc_pilot_staff_slots(uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.hc_pilot_flow_touch()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_OP='UPDATE' THEN NEW.created_at:=OLD.created_at; ELSE NEW.created_at:=clock_timestamp(); END IF;
 NEW.updated_at:=clock_timestamp(); RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.hc_pilot_flow_touch() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hc_pilot_flow_touch() TO service_role;
CREATE TRIGGER hc_work_touch BEFORE INSERT OR UPDATE ON public.hc_pilot_work_items FOR EACH ROW EXECUTE FUNCTION public.hc_pilot_flow_touch();
CREATE TRIGGER hc_slots_touch BEFORE INSERT OR UPDATE ON public.hc_pilot_booking_slots FOR EACH ROW EXECUTE FUNCTION public.hc_pilot_flow_touch();
CREATE TRIGGER hc_waitlist_touch BEFORE INSERT OR UPDATE ON public.hc_pilot_waitlist FOR EACH ROW EXECUTE FUNCTION public.hc_pilot_flow_touch();
CREATE TRIGGER hc_checkin_touch BEFORE INSERT OR UPDATE ON public.hc_pilot_checkins FOR EACH ROW EXECUTE FUNCTION public.hc_pilot_flow_touch();

CREATE OR REPLACE FUNCTION public.hc_pilot_flow_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE event text;
BEGIN
 event:=CASE WHEN TG_TABLE_NAME='hc_pilot_work_items' THEN CASE WHEN TG_OP='INSERT' THEN 'work_created' ELSE 'work_updated' END ELSE CASE WHEN TG_OP='INSERT' THEN 'checkin_submitted' WHEN NEW.status='accepted' THEN 'checkin_accepted' ELSE 'checkin_returned' END END;
 INSERT INTO public.hc_pilot_audit(clinic_id,patient_id,actor,actor_email,action) VALUES(NEW.clinic_id,NEW.patient_id,auth.uid(),nullif(auth.jwt()->>'email',''),event);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.hc_pilot_flow_audit() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hc_pilot_flow_audit() TO service_role;
CREATE TRIGGER hc_work_audit AFTER INSERT OR UPDATE ON public.hc_pilot_work_items FOR EACH ROW EXECUTE FUNCTION public.hc_pilot_flow_audit();
CREATE TRIGGER hc_checkin_audit AFTER INSERT OR UPDATE ON public.hc_pilot_checkins FOR EACH ROW EXECUTE FUNCTION public.hc_pilot_flow_audit();
CREATE INDEX hc_pilot_work_clinic ON public.hc_pilot_work_items(clinic_id,patient_id);
CREATE INDEX hc_pilot_checkin_clinic ON public.hc_pilot_checkins(clinic_id,patient_id,created_at);
CREATE INDEX hc_pilot_waitlist_clinic ON public.hc_pilot_waitlist(clinic_id,provider_id,created_at);