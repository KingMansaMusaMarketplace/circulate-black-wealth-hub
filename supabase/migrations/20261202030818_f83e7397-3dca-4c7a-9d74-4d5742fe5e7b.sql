CREATE TABLE public.hc_pilot_work_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES public.hc_clinics(id) ON DELETE CASCADE,
 patient_id uuid NOT NULL REFERENCES public.hc_pilot_patients(id) ON DELETE CASCADE,
 kind text NOT NULL, source_id uuid NOT NULL, assigned_to uuid, due_at timestamptz,
 followup_label text, status text NOT NULL DEFAULT 'open', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(clinic_id,kind,source_id)
);
GRANT SELECT ON public.hc_pilot_work_items TO authenticated;
GRANT ALL ON public.hc_pilot_work_items TO service_role;
ALTER TABLE public.hc_pilot_work_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read permitted fictional work" ON public.hc_pilot_work_items FOR SELECT TO authenticated USING (
 EXISTS(SELECT 1 FROM public.hc_pilot_patients p WHERE p.id=patient_id AND p.clinic_id=hc_pilot_work_items.clinic_id AND NOT p.is_real AND p.test_patient_confirmed)
 AND ((kind IN ('note','lab','followup') AND public.hc_has_clinic_role(clinic_id,ARRAY['owner','doctor','nurse'])) OR (kind IN ('claim','billing_note') AND public.hc_has_clinic_role(clinic_id,ARRAY['owner','doctor','biller'])))
);

CREATE TABLE public.hc_pilot_booking_slots (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES public.hc_clinics(id) ON DELETE CASCADE,
 provider_id uuid NOT NULL, starts_at timestamptz NOT NULL, duration_min integer NOT NULL, visit_type text NOT NULL,
 published boolean NOT NULL DEFAULT true, appointment_id uuid REFERENCES public.hc_pilot_appointments(id) ON DELETE SET NULL,
 created_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.hc_pilot_booking_slots TO authenticated;
GRANT ALL ON public.hc_pilot_booking_slots TO service_role;
ALTER TABLE public.hc_pilot_booking_slots ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Scheduling staff read published slots" ON public.hc_pilot_booking_slots FOR SELECT TO authenticated USING (public.hc_has_clinic_role(clinic_id,ARRAY['owner','doctor','nurse','front_desk']));
CREATE INDEX hc_pilot_slots_provider ON public.hc_pilot_booking_slots(clinic_id,provider_id,starts_at);

CREATE TABLE public.hc_pilot_waitlist (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES public.hc_clinics(id) ON DELETE CASCADE,
 patient_id uuid NOT NULL REFERENCES public.hc_pilot_patients(id) ON DELETE CASCADE, provider_id uuid NOT NULL, visit_type text NOT NULL,
 duration_min integer NOT NULL, earliest_at timestamptz NOT NULL, latest_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'waiting', declined_slots uuid[] NOT NULL DEFAULT '{}',
 created_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.hc_pilot_waitlist TO authenticated;
GRANT ALL ON public.hc_pilot_waitlist TO service_role;
ALTER TABLE public.hc_pilot_waitlist ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff or linked tester read own waitlist" ON public.hc_pilot_waitlist FOR SELECT TO authenticated USING (
 EXISTS(SELECT 1 FROM public.hc_pilot_patients p WHERE p.id=patient_id AND p.clinic_id=hc_pilot_waitlist.clinic_id AND NOT p.is_real AND p.test_patient_confirmed)
 AND (public.hc_has_clinic_role(clinic_id,ARRAY['owner','doctor','nurse','front_desk']) OR public.hc_portal_patient(patient_id))
);
CREATE UNIQUE INDEX hc_pilot_waitlist_one_active ON public.hc_pilot_waitlist(patient_id,provider_id,visit_type,duration_min) WHERE status='waiting';

CREATE TABLE public.hc_pilot_checkins (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES public.hc_clinics(id) ON DELETE CASCADE,
 patient_id uuid NOT NULL REFERENCES public.hc_pilot_patients(id) ON DELETE CASCADE,
 appointment_id uuid NOT NULL REFERENCES public.hc_pilot_appointments(id) ON DELETE CASCADE,
 details jsonb NOT NULL, baseline jsonb NOT NULL, visit_focus text NOT NULL, acknowledgment_version text NOT NULL,
 fictional_confirmed boolean NOT NULL, submitted_by uuid NOT NULL DEFAULT auth.uid(), status text NOT NULL DEFAULT 'pending',
 review_reason text, reviewed_by uuid, reviewed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.hc_pilot_checkins TO authenticated;
GRANT ALL ON public.hc_pilot_checkins TO service_role;
ALTER TABLE public.hc_pilot_checkins ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff or linked tester read fictional checkin" ON public.hc_pilot_checkins FOR SELECT TO authenticated USING (
 EXISTS(SELECT 1 FROM public.hc_pilot_patients p WHERE p.id=patient_id AND p.clinic_id=hc_pilot_checkins.clinic_id AND NOT p.is_real AND p.test_patient_confirmed)
 AND (public.hc_has_clinic_role(clinic_id,ARRAY['owner','doctor','nurse','front_desk']) OR public.hc_portal_patient(patient_id))
);
CREATE UNIQUE INDEX hc_pilot_checkin_one_pending ON public.hc_pilot_checkins(appointment_id) WHERE status='pending';

CREATE OR REPLACE FUNCTION public.hc_pilot_work_queue(_clinic uuid)
RETURNS TABLE(kind text,source_id uuid,patient_id uuid,title text,source_status text,assigned_to uuid,due_at timestamptz,work_updated_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH sources AS (
 SELECT 'note'::text k,n.id sid,n.patient_id pid,'Unsigned visit note'::text label,n.status state FROM public.hc_pilot_visit_notes n
 WHERE n.clinic_id=_clinic AND n.status='draft' AND public.hc_has_clinic_role(_clinic,ARRAY['owner','doctor','nurse'])
 UNION ALL
 SELECT 'lab',l.id,l.patient_id,'Outstanding laboratory order',l.status FROM public.hc_pilot_lab_orders l
 WHERE l.clinic_id=_clinic AND l.status IN ('ordered','collected') AND public.hc_has_clinic_role(_clinic,ARRAY['owner','doctor','nurse'])
 UNION ALL
 SELECT 'claim',c.id,c.patient_id,'Incomplete practice claim',c.status FROM public.hc_pilot_claims c
 WHERE c.clinic_id=_clinic AND c.status='draft' AND public.hc_has_clinic_role(_clinic,ARRAY['owner','doctor','biller'])
 UNION ALL
 SELECT 'billing_note',n.id,n.patient_id,'Signed visit awaiting billing review','signed' FROM public.hc_pilot_visit_notes n
 WHERE n.clinic_id=_clinic AND n.status='signed' AND public.hc_has_clinic_role(_clinic,ARRAY['owner','doctor','biller'])
 AND NOT EXISTS(SELECT 1 FROM public.hc_pilot_claims c WHERE c.visit_note_id=n.id AND c.status <> 'void')
 UNION ALL
 SELECT 'followup',w.source_id,w.patient_id,w.followup_label,w.status FROM public.hc_pilot_work_items w
 WHERE w.clinic_id=_clinic AND w.kind='followup' AND public.hc_has_clinic_role(_clinic,ARRAY['owner','doctor','nurse'])
 ) SELECT s.k,s.sid,s.pid,s.label,s.state,w.assigned_to,w.due_at,w.updated_at
 FROM sources s JOIN public.hc_pilot_patients p ON p.id=s.pid AND p.clinic_id=_clinic AND NOT p.is_real AND p.test_patient_confirmed AND p.archived_at IS NULL
 LEFT JOIN public.hc_pilot_work_items w ON w.clinic_id=_clinic AND w.kind=s.k AND w.source_id=s.sid
 WHERE public.hc_is_member(_clinic) ORDER BY w.due_at NULLS LAST,s.k,s.sid;
$$;
REVOKE ALL ON FUNCTION public.hc_pilot_work_queue(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hc_pilot_work_queue(uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.hc_pilot_assign_work(_clinic uuid,_patient uuid,_kind text,_source uuid,_assignee uuid,_due timestamptz,_expected timestamptz DEFAULT NULL,_label text DEFAULT NULL,_done boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE w public.hc_pilot_work_items; sid uuid; required_roles text[];
BEGIN
 required_roles:=CASE WHEN _kind IN ('claim','billing_note') THEN ARRAY['owner','doctor','biller'] ELSE ARRAY['owner','doctor','nurse'] END;
 IF NOT public.hc_has_clinic_role(_clinic,required_roles) OR _kind NOT IN ('note','lab','claim','billing_note','followup') THEN RAISE EXCEPTION 'This work is not available to your role'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.hc_pilot_patients WHERE id=_patient AND clinic_id=_clinic AND NOT is_real AND test_patient_confirmed AND archived_at IS NULL) THEN RAISE EXCEPTION 'Made-up test patients only'; END IF;
 IF _assignee IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.hc_members WHERE clinic_id=_clinic AND user_id=_assignee AND role=ANY(required_roles)) THEN RAISE EXCEPTION 'Assign a permitted member of this clinic'; END IF;
 IF _due IS NOT NULL AND (_due < now()-interval '400 days' OR _due > now()+interval '400 days') THEN RAISE EXCEPTION 'Choose a due date within 400 days'; END IF;
 IF _kind='followup' THEN
 IF _label IS NULL OR _label NOT IN ('Arrange follow-up appointment','Review pending results','Review medicines at follow-up','Contact tester in My Chart') THEN RAISE EXCEPTION 'Choose a follow-up task'; END IF;
 ELSE
 IF _source IS NULL OR NOT EXISTS(SELECT 1 FROM public.hc_pilot_work_queue(_clinic) q WHERE q.kind=_kind AND q.source_id=_source AND q.patient_id=_patient) THEN RAISE EXCEPTION 'The source work is no longer open'; END IF;
 IF _done THEN RAISE EXCEPTION 'Complete the underlying note, order or claim; a task cannot do that'; END IF;
 END IF;
 sid:=coalesce(_source,gen_random_uuid());
 PERFORM pg_advisory_xact_lock(hashtext('hc_work:'||_clinic::text||_kind||sid::text));
 SELECT * INTO w FROM public.hc_pilot_work_items WHERE clinic_id=_clinic AND kind=_kind AND source_id=sid FOR UPDATE;
 IF w.id IS NOT NULL AND (w.patient_id<>_patient OR _expected IS DISTINCT FROM w.updated_at) THEN RAISE EXCEPTION 'Work changed; refresh before updating'; END IF;
 IF w.id IS NULL AND _expected IS NOT NULL THEN RAISE EXCEPTION 'Work changed; refresh before updating'; END IF;
 INSERT INTO public.hc_pilot_work_items(clinic_id,patient_id,kind,source_id,assigned_to,due_at,followup_label,status)
 VALUES(_clinic,_patient,_kind,sid,_assignee,_due,CASE WHEN _kind='followup' THEN _label END,CASE WHEN _kind='followup' AND _done THEN 'done' ELSE 'open' END)
 ON CONFLICT(clinic_id,kind,source_id) DO UPDATE SET assigned_to=excluded.assigned_to,due_at=excluded.due_at,status=excluded.status,updated_at=clock_timestamp()
 RETURNING id INTO sid; RETURN sid;
END $$;
REVOKE ALL ON FUNCTION public.hc_pilot_assign_work(uuid,uuid,text,uuid,uuid,timestamptz,timestamptz,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hc_pilot_assign_work(uuid,uuid,text,uuid,uuid,timestamptz,timestamptz,text,boolean) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.hc_pilot_publish_slot(_clinic uuid,_provider uuid,_start timestamptz,_duration integer,_type text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE sid uuid;
BEGIN
 IF NOT public.hc_has_clinic_role(_clinic,ARRAY['owner','doctor','nurse','front_desk']) THEN RAISE EXCEPTION 'Scheduling staff only'; END IF;
 IF _start IS NULL OR _start <= now() OR _start > now()+interval '400 days' OR _duration IS NULL OR _duration NOT IN (10,15,20,30,40,60,90) OR _type IS NULL OR _type NOT IN ('new_patient','follow_up','annual','telehealth','procedure') THEN RAISE EXCEPTION 'Choose a future slot, valid length and non-urgent visit type'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.hc_members WHERE clinic_id=_clinic AND user_id=_provider AND role IN ('owner','doctor','nurse')) THEN RAISE EXCEPTION 'Choose a provider in this clinic'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('hc_pilot_appt:'||_provider::text));
 IF EXISTS(SELECT 1 FROM public.hc_pilot_booking_slots s WHERE s.clinic_id=_clinic AND s.provider_id=_provider AND s.published AND tstzrange(s.starts_at,s.starts_at+make_interval(mins=>s.duration_min),'[)') && tstzrange(_start,_start+make_interval(mins=>_duration),'[)')) OR EXISTS(SELECT 1 FROM public.hc_pilot_appointments a WHERE a.clinic_id=_clinic AND a.provider_id=_provider AND a.status IN ('scheduled','checked_in') AND tstzrange(a.starts_at,a.starts_at+make_interval(mins=>a.duration_min),'[)') && tstzrange(_start,_start+make_interval(mins=>_duration),'[)')) THEN RAISE EXCEPTION 'That slot overlaps existing availability or an appointment'; END IF;
 INSERT INTO public.hc_pilot_booking_slots(clinic_id,provider_id,starts_at,duration_min,visit_type) VALUES(_clinic,_provider,_start,_duration,_type) RETURNING id INTO sid; RETURN sid;
END $$;
REVOKE ALL ON FUNCTION public.hc_pilot_publish_slot(uuid,uuid,timestamptz,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hc_pilot_publish_slot(uuid,uuid,timestamptz,integer,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.hc_pilot_withdraw_slot(_slot uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.hc_pilot_booking_slots;
BEGIN
 SELECT * INTO s FROM public.hc_pilot_booking_slots WHERE id=_slot;
 IF s.id IS NULL OR NOT public.hc_has_clinic_role(s.clinic_id,ARRAY['owner','doctor','nurse','front_desk']) THEN RAISE EXCEPTION 'Scheduling staff only'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('hc_pilot_appt:'||s.provider_id::text));
 UPDATE public.hc_pilot_booking_slots SET published=false,updated_at=clock_timestamp() WHERE id=_slot; RETURN _slot;
END $$;
REVOKE ALL ON FUNCTION public.hc_pilot_withdraw_slot(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hc_pilot_withdraw_slot(uuid) TO authenticated,service_role;

-- Internal FIFO selector. No public access; caller-facing actions independently check preview and own-patient access.
CREATE OR REPLACE FUNCTION public.hc_pilot_slot_first_waiter(_slot uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT w.patient_id FROM public.hc_pilot_waitlist w JOIN public.hc_pilot_booking_slots s ON s.id=_slot
 JOIN public.hc_pilot_patients p ON p.id=w.patient_id AND p.clinic_id=w.clinic_id AND NOT p.is_real AND p.test_patient_confirmed AND p.archived_at IS NULL
 WHERE w.clinic_id=s.clinic_id AND w.provider_id=s.provider_id AND w.visit_type=s.visit_type AND w.duration_min=s.duration_min AND w.status='waiting'
 AND s.starts_at >= w.earliest_at AND s.starts_at <= w.latest_at AND NOT(s.id=ANY(w.declined_slots))
 AND EXISTS(SELECT 1 FROM public.hc_pilot_portal_links l WHERE l.patient_id=w.patient_id AND l.active)
 ORDER BY w.created_at,w.id LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.hc_pilot_slot_first_waiter(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hc_pilot_slot_first_waiter(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.hc_pilot_portal_slots(_patient uuid)
RETURNS TABLE(id uuid,provider_id uuid,provider_name text,starts_at timestamptz,duration_min integer,visit_type text,is_offer boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE cid uuid;
BEGIN
 IF NOT public.hc_portal_patient(_patient) THEN RAISE EXCEPTION 'Approved linked tester access required'; END IF;
 SELECT clinic_id INTO cid FROM public.hc_pilot_patients WHERE hc_pilot_patients.id=_patient AND NOT is_real AND test_patient_confirmed AND archived_at IS NULL;
 IF cid IS NULL THEN RAISE EXCEPTION 'Made-up active test patients only'; END IF;
 RETURN QUERY SELECT s.id,s.provider_id,coalesce(m.display_name,'Care team provider'),s.starts_at,s.duration_min,s.visit_type,public.hc_pilot_slot_first_waiter(s.id)=_patient
 FROM public.hc_pilot_booking_slots s JOIN public.hc_members m ON m.clinic_id=s.clinic_id AND m.user_id=s.provider_id AND m.role IN ('owner','doctor','nurse')
 WHERE s.clinic_id=cid AND s.published AND s.starts_at>now()
 AND (public.hc_pilot_slot_first_waiter(s.id) IS NULL OR public.hc_pilot_slot_first_waiter(s.id)=_patient)
 AND NOT EXISTS(SELECT 1 FROM public.hc_pilot_appointments a WHERE a.clinic_id=cid AND a.provider_id=s.provider_id AND a.status IN ('scheduled','checked_in') AND tstzrange(a.starts_at,a.starts_at+make_interval(mins=>a.duration_min),'[)') && tstzrange(s.starts_at,s.starts_at+make_interval(mins=>s.duration_min),'[)'))
 ORDER BY s.starts_at LIMIT 200;
END $$;
REVOKE ALL ON FUNCTION public.hc_pilot_portal_slots(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hc_pilot_portal_slots(uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.hc_pilot_waitlist_action(_patient uuid,_action text,_provider uuid DEFAULT NULL,_type text DEFAULT NULL,_duration integer DEFAULT 20,_earliest timestamptz DEFAULT NULL,_latest timestamptz DEFAULT NULL,_entry uuid DEFAULT NULL,_slot uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cid uuid; w public.hc_pilot_waitlist; outid uuid;
BEGIN
 IF NOT public.hc_portal_patient(_patient) THEN RAISE EXCEPTION 'Approved linked tester access required'; END IF;
 SELECT clinic_id INTO cid FROM public.hc_pilot_patients WHERE id=_patient AND NOT is_real AND test_patient_confirmed AND archived_at IS NULL;
 IF cid IS NULL THEN RAISE EXCEPTION 'Made-up active test patients only'; END IF;
 IF _action='join' THEN
 IF _provider IS NULL OR NOT EXISTS(SELECT 1 FROM public.hc_members WHERE clinic_id=cid AND user_id=_provider AND role IN ('owner','doctor','nurse')) OR _type IS NULL OR _type NOT IN ('new_patient','follow_up','annual','telehealth','procedure') OR _duration IS NULL OR _duration NOT IN (10,15,20,30,40,60,90) OR _earliest IS NULL OR _latest IS NULL OR _latest < _earliest OR _latest<=now() OR _latest >now()+interval '400 days' OR _earliest<now()-interval '1 day' THEN RAISE EXCEPTION 'Choose a provider, visit type, length and valid date range'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('hc_pilot_appt:'||_provider::text));
 INSERT INTO public.hc_pilot_waitlist(clinic_id,patient_id,provider_id,visit_type,duration_min,earliest_at,latest_at) VALUES(cid,_patient,_provider,_type,_duration,_earliest,_latest) RETURNING id INTO outid;
 ELSE
 SELECT * INTO w FROM public.hc_pilot_waitlist WHERE id=_entry AND patient_id=_patient AND clinic_id=cid;
 IF w.id IS NULL OR w.status<>'waiting' THEN RAISE EXCEPTION 'This waitlist entry is no longer active'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('hc_pilot_appt:'||w.provider_id::text));
 SELECT * INTO w FROM public.hc_pilot_waitlist WHERE id=_entry FOR UPDATE;
 IF w.status<>'waiting' THEN RAISE EXCEPTION 'Waitlist changed; refresh'; END IF;
 IF _action='leave' THEN UPDATE public.hc_pilot_waitlist SET status='left',updated_at=clock_timestamp() WHERE id=w.id;
 ELSIF _action='decline' THEN
 IF _slot IS NULL OR public.hc_pilot_slot_first_waiter(_slot) IS DISTINCT FROM _patient OR NOT EXISTS(SELECT 1 FROM public.hc_pilot_booking_slots s WHERE s.id=_slot AND s.clinic_id=cid AND s.provider_id=w.provider_id AND s.visit_type=w.visit_type AND s.duration_min=w.duration_min AND s.starts_at BETWEEN w.earliest_at AND w.latest_at) THEN RAISE EXCEPTION 'No matching offer'; END IF;
 UPDATE public.hc_pilot_waitlist SET declined_slots=array_append(declined_slots,_slot),updated_at=clock_timestamp() WHERE id=w.id;
 ELSE RAISE EXCEPTION 'Choose join, leave or decline'; END IF; outid:=w.id;
 END IF; RETURN outid;
END $$;
REVOKE ALL ON FUNCTION public.hc_pilot_waitlist_action(uuid,text,uuid,text,integer,timestamptz,timestamptz,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hc_pilot_waitlist_action(uuid,text,uuid,text,integer,timestamptz,timestamptz,uuid,uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.hc_pilot_portal_providers(_patient uuid)
RETURNS TABLE(user_id uuid,display_name text) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE cid uuid;
BEGIN
 IF NOT public.hc_portal_patient(_patient) THEN RAISE EXCEPTION 'Approved linked tester access required'; END IF;
 SELECT clinic_id INTO cid FROM public.hc_pilot_patients WHERE id=_patient AND NOT is_real AND test_patient_confirmed AND archived_at IS NULL;
 RETURN QUERY SELECT m.user_id,coalesce(m.display_name,'Care team provider') FROM public.hc_members m WHERE m.clinic_id=cid AND m.role IN ('owner','doctor','nurse') ORDER BY m.created_at;
END $$;
REVOKE ALL ON FUNCTION public.hc_pilot_portal_providers(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hc_pilot_portal_providers(uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.hc_pilot_book_slot(_patient uuid,_slot uuid,_move uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.hc_pilot_booking_slots; a public.hc_pilot_appointments; cid uuid; aid uuid; first_patient uuid;
BEGIN
 IF NOT public.hc_portal_patient(_patient) THEN RAISE EXCEPTION 'Approved linked tester access required'; END IF;
 SELECT clinic_id INTO cid FROM public.hc_pilot_patients WHERE id=_patient AND NOT is_real AND test_patient_confirmed AND archived_at IS NULL;
 SELECT * INTO s FROM public.hc_pilot_booking_slots WHERE id=_slot AND clinic_id=cid;
 IF s.id IS NULL THEN RAISE EXCEPTION 'Slot unavailable'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('hc_pilot_appt:'||s.provider_id::text));
 SELECT * INTO s FROM public.hc_pilot_booking_slots WHERE id=_slot FOR UPDATE;
 IF NOT s.published OR s.starts_at<=now() OR NOT EXISTS(SELECT 1 FROM public.hc_members WHERE clinic_id=cid AND user_id=s.provider_id AND role IN ('owner','doctor','nurse')) THEN RAISE EXCEPTION 'Slot unavailable'; END IF;
 first_patient:=public.hc_pilot_slot_first_waiter(_slot);
 IF first_patient IS NOT NULL AND first_patient<>_patient THEN RAISE EXCEPTION 'This slot is offered to the next waiting tester'; END IF;
 IF _move IS NOT NULL THEN
 SELECT * INTO a FROM public.hc_pilot_appointments WHERE id=_move AND patient_id=_patient AND clinic_id=cid FOR UPDATE;
 IF a.id IS NULL OR a.status<>'scheduled' OR a.starts_at<=now() THEN RAISE EXCEPTION 'Only your future booked appointment can be moved'; END IF;
 IF a.provider_id<>s.provider_id OR a.visit_type<>s.visit_type OR a.duration_min<>s.duration_min THEN RAISE EXCEPTION 'Choose the same provider, visit type and length when moving'; END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM public.hc_pilot_appointments ap WHERE ap.clinic_id=cid AND ap.provider_id=s.provider_id AND ap.status IN ('scheduled','checked_in') AND ( _move IS NULL OR ap.id<>_move ) AND tstzrange(ap.starts_at,ap.starts_at+make_interval(mins=>ap.duration_min),'[)') && tstzrange(s.starts_at,s.starts_at+make_interval(mins=>s.duration_min),'[)')) THEN RAISE EXCEPTION 'Another appointment has taken that time'; END IF;
 IF EXISTS(SELECT 1 FROM public.hc_pilot_appointments ap WHERE ap.clinic_id=cid AND ap.patient_id=_patient AND ap.status IN ('scheduled','checked_in') AND (_move IS NULL OR ap.id<>_move) AND tstzrange(ap.starts_at,ap.starts_at+make_interval(mins=>ap.duration_min),'[)') && tstzrange(s.starts_at,s.starts_at+make_interval(mins=>s.duration_min),'[)')) THEN RAISE EXCEPTION 'You already have an appointment at that time'; END IF;
 IF _move IS NULL THEN
 INSERT INTO public.hc_pilot_appointments(clinic_id,patient_id,provider_id,starts_at,duration_min,visit_type) VALUES(cid,_patient,s.provider_id,s.starts_at,s.duration_min,s.visit_type) RETURNING id INTO aid;
 ELSE UPDATE public.hc_pilot_appointments SET starts_at=s.starts_at WHERE id=_move RETURNING id INTO aid; END IF;
 UPDATE public.hc_pilot_booking_slots SET appointment_id=aid,updated_at=clock_timestamp() WHERE id=s.id;
 UPDATE public.hc_pilot_waitlist SET status='booked',updated_at=clock_timestamp() WHERE patient_id=_patient AND provider_id=s.provider_id AND visit_type=s.visit_type AND duration_min=s.duration_min AND status='waiting';
 RETURN aid;
END $$;
REVOKE ALL ON FUNCTION public.hc_pilot_book_slot(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hc_pilot_book_slot(uuid,uuid,uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.hc_pilot_portal_cancel(_appointment uuid,_expected timestamptz,_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.hc_pilot_appointments;
BEGIN
 SELECT * INTO a FROM public.hc_pilot_appointments WHERE id=_appointment FOR UPDATE;
 IF a.id IS NULL OR NOT public.hc_portal_patient(a.patient_id) OR NOT EXISTS(SELECT 1 FROM public.hc_pilot_patients p WHERE p.id=a.patient_id AND p.test_patient_confirmed AND NOT p.is_real AND p.archived_at IS NULL) THEN RAISE EXCEPTION 'Approved linked tester access required'; END IF;
 IF a.status<>'scheduled' OR a.starts_at<=now() OR a.updated_at IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'Appointment changed or can no longer be cancelled'; END IF;
 IF _reason IS NULL OR length(trim(_reason))<3 OR length(trim(_reason))>300 OR _reason ~ '[0-9]{3}-[0-9]{2}-[0-9]{4}' THEN RAISE EXCEPTION 'Give a made-up cancellation reason (3 to 300 characters, no Social Security numbers)'; END IF;
 UPDATE public.hc_pilot_appointments SET status='cancelled',status_reason=trim(_reason) WHERE id=a.id; RETURN a.id;
END $$;
REVOKE ALL ON FUNCTION public.hc_pilot_portal_cancel(uuid,timestamptz,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hc_pilot_portal_cancel(uuid,timestamptz,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.hc_pilot_checkin_details(_patient uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT jsonb_build_object('phone',coalesce(phone,''),'address_line',coalesce(address_line,''),'city',coalesce(city,''),'state_region',coalesce(state_region,''),'postal_code',coalesce(postal_code,''),'preferred_language',coalesce(preferred_language,''),'insurance_company',coalesce(insurance_company,''),'insurance_plan',coalesce(insurance_plan,''),'insurance_member_id',coalesce(insurance_member_id,'')) FROM public.hc_pilot_patients WHERE id=_patient;
$$;
REVOKE ALL ON FUNCTION public.hc_pilot_checkin_details(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hc_pilot_checkin_details(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.hc_pilot_submit_checkin(_appointment uuid,_details jsonb,_focus text,_ack text,_fictional boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.hc_pilot_appointments; kv record; lim integer; cid uuid;
BEGIN
 SELECT * INTO a FROM public.hc_pilot_appointments WHERE id=_appointment FOR UPDATE;
 IF a.id IS NULL OR NOT public.hc_portal_patient(a.patient_id) OR NOT EXISTS(SELECT 1 FROM public.hc_pilot_patients p WHERE p.id=a.patient_id AND p.clinic_id=a.clinic_id AND NOT p.is_real AND p.test_patient_confirmed AND p.archived_at IS NULL) THEN RAISE EXCEPTION 'Approved linked fictional-patient access required'; END IF;
 IF a.status<>'scheduled' OR a.starts_at<=now() THEN RAISE EXCEPTION 'Choose a future booked appointment'; END IF;
 IF _fictional IS DISTINCT FROM true OR _ack IS DISTINCT FROM 'sample-checkin-v1' THEN RAISE EXCEPTION 'Acknowledge the sample form and confirm all details are made up'; END IF;
 IF _focus IS NULL OR _focus NOT IN ('routine','medication_review','results_review','other') OR _details IS NULL OR jsonb_typeof(_details)<>'object' OR (SELECT count(*) FROM jsonb_object_keys(_details))<>10 THEN RAISE EXCEPTION 'Choose a visit focus and complete the permitted detail fields'; END IF;
 FOR kv IN SELECT key,value FROM jsonb_each(_details) LOOP
 lim:=CASE kv.key WHEN 'phone' THEN 30 WHEN 'address_line' THEN 160 WHEN 'city' THEN 80 WHEN 'state_region' THEN 60 WHEN 'postal_code' THEN 20 WHEN 'preferred_language' THEN 60 WHEN 'insurance_company' THEN 120 WHEN 'insurance_plan' THEN 120 WHEN 'insurance_member_id' THEN 60 ELSE 0 END;
 IF lim=0 OR jsonb_typeof(kv.value)<>'string' OR length(_details->>kv.key)>lim OR (_details->>kv.key) ~ '[0-9]{3}-[0-9]{2}-[0-9]{4}' THEN RAISE EXCEPTION 'Invalid field, excessive length or prohibited identifier'; END IF;
 END LOOP;
 IF (_details->>'phone')<>'' AND (_details->>'phone') !~ '^555-01[0-9]{2}$' THEN RAISE EXCEPTION 'Use a fictional phone such as 555-0101'; END IF;
 IF (_details->>'insurance_member_id')<>'' AND (_details->>'insurance_member_id') !~ '^SAMPLE-[A-Z0-9-]{1,50}$' THEN RAISE EXCEPTION 'Use a SAMPLE- insurance member ID'; END IF;
 INSERT INTO public.hc_pilot_checkins(clinic_id,patient_id,appointment_id,details,baseline,visit_focus,acknowledgment_version,fictional_confirmed)
 VALUES(a.clinic_id,a.patient_id,a.id,_details,public.hc_pilot_checkin_details(a.patient_id),_focus,_ack,_fictional) RETURNING id INTO cid; RETURN cid;
END $$;
REVOKE ALL ON FUNCTION public.hc_pilot_submit_checkin(uuid,jsonb,text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hc_pilot_submit_checkin(uuid,jsonb,text,text,boolean) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.hc_pilot_review_checkin(_submission uuid,_decision text,_expected timestamptz,_reason text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.hc_pilot_checkins; kv record; current_details jsonb; merged jsonb;
BEGIN
 SELECT * INTO c FROM public.hc_pilot_checkins WHERE id=_submission FOR UPDATE;
 IF c.id IS NULL OR NOT public.hc_has_clinic_role(c.clinic_id,ARRAY['owner','doctor','nurse','front_desk']) THEN RAISE EXCEPTION 'Authorized check-in staff only'; END IF;
 PERFORM 1 FROM public.hc_pilot_patients p WHERE p.id=c.patient_id AND p.clinic_id=c.clinic_id AND NOT p.is_real AND p.test_patient_confirmed AND p.archived_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Made-up active test patients only'; END IF;
 PERFORM 1 FROM public.hc_pilot_appointments a WHERE a.id=c.appointment_id AND a.status='scheduled' AND a.starts_at>now() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Appointment changed; this submission cannot be accepted'; END IF;
 IF c.status<>'pending' OR c.updated_at IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'Submission changed; refresh before reviewing'; END IF;
 IF _decision NOT IN ('accepted','returned') OR _decision IS NULL THEN RAISE EXCEPTION 'Choose accept or return'; END IF;
 IF _reason IS NOT NULL AND (length(trim(_reason))>200 OR _reason ~ '[0-9]{3}-[0-9]{2}-[0-9]{4}') THEN RAISE EXCEPTION 'Use a short fictional-only review reason'; END IF;
 IF _decision='returned' AND coalesce(length(trim(_reason)),0)<3 THEN RAISE EXCEPTION 'Give a reason for returning this submission'; END IF;
 IF _decision='accepted' THEN
 current_details:=public.hc_pilot_checkin_details(c.patient_id); merged:=current_details;
 FOR kv IN SELECT key,value FROM jsonb_each(c.details) LOOP
 IF kv.value IS DISTINCT FROM (c.baseline->kv.key) THEN
 IF (current_details->kv.key) IS DISTINCT FROM (c.baseline->kv.key) THEN RAISE EXCEPTION 'Patient details changed after submission; return it for correction'; END IF;
 merged:=jsonb_set(merged,ARRAY[kv.key],kv.value);
 END IF;
 END LOOP;
 UPDATE public.hc_pilot_patients SET phone=nullif(merged->>'phone',''),address_line=nullif(merged->>'address_line',''),city=nullif(merged->>'city',''),state_region=nullif(merged->>'state_region',''),postal_code=nullif(merged->>'postal_code',''),preferred_language=nullif(merged->>'preferred_language',''),insurance_company=nullif(merged->>'insurance_company',''),insurance_plan=nullif(merged->>'insurance_plan',''),insurance_member_id=nullif(merged->>'insurance_member_id','') WHERE id=c.patient_id;
 END IF;
 UPDATE public.hc_pilot_checkins SET status=_decision,review_reason=nullif(trim(_reason),''),reviewed_by=auth.uid(),reviewed_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=c.id;
 RETURN c.id;
END $$;
REVOKE ALL ON FUNCTION public.hc_pilot_review_checkin(uuid,text,timestamptz,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hc_pilot_review_checkin(uuid,text,timestamptz,text) TO authenticated,service_role;