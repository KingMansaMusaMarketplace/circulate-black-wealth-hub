CREATE TABLE public.hc_pilot_rpm_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL,
  patient_id uuid NOT NULL REFERENCES public.hc_pilot_patients(id) ON DELETE CASCADE,
  program text NOT NULL,
  devices text[] NOT NULL,
  consent_on date NOT NULL,
  education_on date,
  sys_high int NOT NULL, sys_low int NOT NULL, dia_high int NOT NULL, dia_low int NOT NULL,
  pulse_high int NOT NULL, pulse_low int NOT NULL,
  glucose_high int NOT NULL, glucose_low int NOT NULL,
  spo2_low int NOT NULL, weight_gain_lb numeric(4,1) NOT NULL,
  status text NOT NULL DEFAULT 'active',
  ended_reason text, ended_at timestamptz,
  is_sample boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL DEFAULT auth.uid(), updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hc_pilot_rpm_enrollments_clinic_idx ON public.hc_pilot_rpm_enrollments(clinic_id, status);
CREATE UNIQUE INDEX hc_pilot_rpm_enrollments_one_active ON public.hc_pilot_rpm_enrollments(patient_id) WHERE status = 'active';
GRANT SELECT, INSERT, UPDATE ON public.hc_pilot_rpm_enrollments TO authenticated;
GRANT ALL ON public.hc_pilot_rpm_enrollments TO service_role;
ALTER TABLE public.hc_pilot_rpm_enrollments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Clinical staff read monitoring enrollments" ON public.hc_pilot_rpm_enrollments FOR SELECT TO authenticated
  USING (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor','nurse']));
CREATE POLICY "Doctors enroll monitoring" ON public.hc_pilot_rpm_enrollments FOR INSERT TO authenticated
  WITH CHECK (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor']) AND created_by = auth.uid());
CREATE POLICY "Doctors change monitoring" ON public.hc_pilot_rpm_enrollments FOR UPDATE TO authenticated
  USING (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor']))
  WITH CHECK (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor']));

CREATE TABLE public.hc_pilot_rpm_readings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL,
  enrollment_id uuid NOT NULL REFERENCES public.hc_pilot_rpm_enrollments(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.hc_pilot_patients(id) ON DELETE CASCADE,
  kind text NOT NULL,
  value numeric(6,1) NOT NULL,
  value2 numeric(6,1),
  pulse int,
  taken_at timestamptz NOT NULL,
  note text,
  is_sample boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hc_pilot_rpm_readings_enrollment_idx ON public.hc_pilot_rpm_readings(enrollment_id, taken_at DESC);
CREATE INDEX hc_pilot_rpm_readings_clinic_idx ON public.hc_pilot_rpm_readings(clinic_id, taken_at DESC);
CREATE INDEX hc_pilot_rpm_readings_patient_idx ON public.hc_pilot_rpm_readings(patient_id);
GRANT SELECT, INSERT ON public.hc_pilot_rpm_readings TO authenticated;
GRANT ALL ON public.hc_pilot_rpm_readings TO service_role;
ALTER TABLE public.hc_pilot_rpm_readings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Clinical staff read home readings" ON public.hc_pilot_rpm_readings FOR SELECT TO authenticated
  USING (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor','nurse']));
CREATE POLICY "Clinical staff add home readings" ON public.hc_pilot_rpm_readings FOR INSERT TO authenticated
  WITH CHECK (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor','nurse']) AND created_by = auth.uid());

CREATE TABLE public.hc_pilot_rpm_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL,
  enrollment_id uuid NOT NULL REFERENCES public.hc_pilot_rpm_enrollments(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.hc_pilot_patients(id) ON DELETE CASCADE,
  reading_id uuid REFERENCES public.hc_pilot_rpm_readings(id) ON DELETE CASCADE,
  kind text NOT NULL,
  detail text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  response_note text,
  acknowledged_by uuid, acknowledged_at timestamptz,
  resolved_by uuid, resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hc_pilot_rpm_alerts_clinic_idx ON public.hc_pilot_rpm_alerts(clinic_id, status, created_at DESC);
CREATE INDEX hc_pilot_rpm_alerts_enrollment_idx ON public.hc_pilot_rpm_alerts(enrollment_id);
CREATE INDEX hc_pilot_rpm_alerts_patient_idx ON public.hc_pilot_rpm_alerts(patient_id);
CREATE INDEX hc_pilot_rpm_alerts_reading_idx ON public.hc_pilot_rpm_alerts(reading_id);
GRANT SELECT, UPDATE ON public.hc_pilot_rpm_alerts TO authenticated;
GRANT ALL ON public.hc_pilot_rpm_alerts TO service_role;
ALTER TABLE public.hc_pilot_rpm_alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Clinical staff read monitoring alerts" ON public.hc_pilot_rpm_alerts FOR SELECT TO authenticated
  USING (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor','nurse']));
CREATE POLICY "Clinical staff respond to monitoring alerts" ON public.hc_pilot_rpm_alerts FOR UPDATE TO authenticated
  USING (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor','nurse']))
  WITH CHECK (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor','nurse']));

CREATE TABLE public.hc_pilot_rpm_time_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL,
  enrollment_id uuid NOT NULL REFERENCES public.hc_pilot_rpm_enrollments(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.hc_pilot_patients(id) ON DELETE CASCADE,
  alert_id uuid REFERENCES public.hc_pilot_rpm_alerts(id) ON DELETE SET NULL,
  minutes int NOT NULL,
  activity text NOT NULL,
  performed_on date NOT NULL,
  attested boolean NOT NULL DEFAULT false,
  note text,
  is_sample boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hc_pilot_rpm_time_logs_enrollment_idx ON public.hc_pilot_rpm_time_logs(enrollment_id, performed_on);
CREATE INDEX hc_pilot_rpm_time_logs_clinic_idx ON public.hc_pilot_rpm_time_logs(clinic_id, performed_on);
CREATE INDEX hc_pilot_rpm_time_logs_patient_idx ON public.hc_pilot_rpm_time_logs(patient_id);
CREATE INDEX hc_pilot_rpm_time_logs_alert_idx ON public.hc_pilot_rpm_time_logs(alert_id);
GRANT SELECT, INSERT ON public.hc_pilot_rpm_time_logs TO authenticated;
GRANT ALL ON public.hc_pilot_rpm_time_logs TO service_role;
ALTER TABLE public.hc_pilot_rpm_time_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Clinical staff read monitoring time" ON public.hc_pilot_rpm_time_logs FOR SELECT TO authenticated
  USING (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor','nurse']));
CREATE POLICY "Clinical staff log own monitoring time" ON public.hc_pilot_rpm_time_logs FOR INSERT TO authenticated
  WITH CHECK (public.hc_has_clinic_role(clinic_id, ARRAY['owner','doctor','nurse']) AND created_by = auth.uid());

-- Enrollment rules: made-up test patients only, doctor-set limits inside safe entry ranges, ended is final.
CREATE OR REPLACE FUNCTION public.hc_pilot_rpm_enrollments_validate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT public.hc_pilot_rcm_patient_ok(NEW.clinic_id, NEW.patient_id) THEN RAISE EXCEPTION 'Home monitoring is for made-up test patients in this clinic only'; END IF;
    IF NEW.status <> 'active' THEN RAISE EXCEPTION 'New enrollments start as active'; END IF;
    IF NEW.program NOT IN ('hypertension','diabetes','heart_failure','copd') THEN RAISE EXCEPTION 'Choose a monitoring program'; END IF;
    IF NEW.consent_on IS NULL OR NEW.consent_on > current_date + 1 THEN RAISE EXCEPTION 'Record the date the practice consent was given'; END IF;
    NEW.created_by := auth.uid(); NEW.created_at := now();
    NEW.is_sample := coalesce(current_setting('hc.rpm_loader', true), '') = '1';
    NEW.ended_reason := NULL; NEW.ended_at := NULL;
  ELSE
    IF OLD.status = 'ended' THEN RAISE EXCEPTION 'This enrollment has ended'; END IF;
    IF NEW.clinic_id <> OLD.clinic_id OR NEW.patient_id <> OLD.patient_id OR NEW.program <> OLD.program OR NEW.consent_on <> OLD.consent_on
       OR NEW.created_by <> OLD.created_by OR NEW.created_at <> OLD.created_at OR NEW.is_sample <> OLD.is_sample THEN
      RAISE EXCEPTION 'Only devices, teaching date, alert limits and status can change';
    END IF;
    IF NEW.status = 'ended' THEN
      NEW.ended_reason := trim(coalesce(NEW.ended_reason, ''));
      IF length(NEW.ended_reason) < 3 OR NOT public.hc_pilot_rcm_text_ok(NEW.ended_reason) THEN RAISE EXCEPTION 'Give a short reason for ending monitoring (no Social Security numbers)'; END IF;
      NEW.ended_at := now();
    ELSIF NEW.status = 'active' THEN NEW.ended_reason := NULL; NEW.ended_at := NULL;
    ELSE RAISE EXCEPTION 'That status change is not allowed';
    END IF;
  END IF;
  IF coalesce(cardinality(NEW.devices), 0) = 0 OR NOT (NEW.devices <@ ARRAY['blood_pressure','weight','glucose','pulse_ox']) THEN RAISE EXCEPTION 'Choose at least one home device'; END IF;
  IF NEW.education_on IS NOT NULL AND NEW.education_on > current_date + 1 THEN RAISE EXCEPTION 'The teaching date cannot be in the future'; END IF;
  IF NEW.sys_high NOT BETWEEN 100 AND 250 OR NEW.sys_low NOT BETWEEN 60 AND 120 OR NEW.sys_low >= NEW.sys_high
     OR NEW.dia_high NOT BETWEEN 60 AND 150 OR NEW.dia_low NOT BETWEEN 30 AND 90 OR NEW.dia_low >= NEW.dia_high
     OR NEW.pulse_high NOT BETWEEN 80 AND 200 OR NEW.pulse_low NOT BETWEEN 30 AND 70
     OR NEW.glucose_high NOT BETWEEN 140 AND 500 OR NEW.glucose_low NOT BETWEEN 40 AND 100
     OR NEW.spo2_low NOT BETWEEN 80 AND 96 OR NEW.weight_gain_lb NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION 'One of the alert limits is outside the range this screen accepts';
  END IF;
  NEW.updated_by := auth.uid(); NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER hc_pilot_rpm_enrollments_validate BEFORE INSERT OR UPDATE ON public.hc_pilot_rpm_enrollments
  FOR EACH ROW EXECUTE FUNCTION public.hc_pilot_rpm_enrollments_validate();

-- Reading rules: active enrollment of a made-up test patient, an enrolled device, believable numbers.
CREATE OR REPLACE FUNCTION public.hc_pilot_rpm_readings_validate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e public.hc_pilot_rpm_enrollments;
BEGIN
  SELECT * INTO e FROM public.hc_pilot_rpm_enrollments WHERE id = NEW.enrollment_id;
  IF e.id IS NULL OR e.clinic_id <> NEW.clinic_id OR e.patient_id <> NEW.patient_id THEN RAISE EXCEPTION 'This reading does not match the enrollment'; END IF;
  IF e.status <> 'active' THEN RAISE EXCEPTION 'Monitoring has ended for this patient'; END IF;
  IF NOT public.hc_pilot_rcm_patient_ok(NEW.clinic_id, NEW.patient_id) THEN RAISE EXCEPTION 'Home readings are for made-up test patients in this clinic only'; END IF;
  IF NOT (NEW.kind = ANY(e.devices)) THEN RAISE EXCEPTION 'This patient is not enrolled with that device'; END IF;
  IF NEW.kind = 'blood_pressure' THEN
    IF NEW.value NOT BETWEEN 50 AND 300 OR NEW.value2 IS NULL OR NEW.value2 NOT BETWEEN 20 AND 200 OR NEW.value2 >= NEW.value THEN RAISE EXCEPTION 'Enter a believable blood pressure (top number above bottom number)'; END IF;
  ELSE
    NEW.value2 := NULL;
    IF NEW.kind = 'weight' AND NEW.value NOT BETWEEN 50 AND 700 THEN RAISE EXCEPTION 'Weight must be between 50 and 700 lb'; END IF;
    IF NEW.kind = 'glucose' AND NEW.value NOT BETWEEN 20 AND 700 THEN RAISE EXCEPTION 'Blood sugar must be between 20 and 700'; END IF;
    IF NEW.kind = 'pulse_ox' AND NEW.value NOT BETWEEN 50 AND 100 THEN RAISE EXCEPTION 'Oxygen level must be between 50 and 100'; END IF;
  END IF;
  IF NEW.pulse IS NOT NULL AND NEW.pulse NOT BETWEEN 20 AND 250 THEN RAISE EXCEPTION 'Pulse must be between 20 and 250'; END IF;
  IF NEW.taken_at > now() + interval '5 minutes' OR NEW.taken_at < now() - interval '60 days' THEN RAISE EXCEPTION 'The reading time must be within the last 60 days'; END IF;
  NEW.note := nullif(trim(coalesce(NEW.note, '')), '');
  IF NOT public.hc_pilot_rcm_text_ok(NEW.note) THEN RAISE EXCEPTION 'Notes must be 200 characters or less with no Social Security numbers'; END IF;
  NEW.created_by := auth.uid(); NEW.created_at := now();
  NEW.is_sample := coalesce(current_setting('hc.rpm_loader', true), '') = '1';
  RETURN NEW;
END $$;
CREATE TRIGGER hc_pilot_rpm_readings_validate BEFORE INSERT ON public.hc_pilot_rpm_readings
  FOR EACH ROW EXECUTE FUNCTION public.hc_pilot_rpm_readings_validate();

-- The system, never the browser, writes an alert when a reading is outside the doctor's limits.
CREATE OR REPLACE FUNCTION public.hc_pilot_rpm_readings_alert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e public.hc_pilot_rpm_enrollments; parts text[] := '{}'; prev numeric;
BEGIN
  SELECT * INTO e FROM public.hc_pilot_rpm_enrollments WHERE id = NEW.enrollment_id;
  IF NEW.kind = 'blood_pressure' THEN
    IF NEW.value > e.sys_high THEN parts := parts || format('Top blood pressure number %s is above the limit of %s', NEW.value::int, e.sys_high); END IF;
    IF NEW.value < e.sys_low THEN parts := parts || format('Top blood pressure number %s is below the limit of %s', NEW.value::int, e.sys_low); END IF;
    IF NEW.value2 > e.dia_high THEN parts := parts || format('Bottom blood pressure number %s is above the limit of %s', NEW.value2::int, e.dia_high); END IF;
    IF NEW.value2 < e.dia_low THEN parts := parts || format('Bottom blood pressure number %s is below the limit of %s', NEW.value2::int, e.dia_low); END IF;
  ELSIF NEW.kind = 'glucose' THEN
    IF NEW.value > e.glucose_high THEN parts := parts || format('Blood sugar %s is above the limit of %s', NEW.value::int, e.glucose_high); END IF;
    IF NEW.value < e.glucose_low THEN parts := parts || format('Blood sugar %s is below the limit of %s', NEW.value::int, e.glucose_low); END IF;
  ELSIF NEW.kind = 'pulse_ox' THEN
    IF NEW.value < e.spo2_low THEN parts := parts || format('Oxygen level %s%% is below the limit of %s%%', NEW.value::int, e.spo2_low); END IF;
  ELSIF NEW.kind = 'weight' THEN
    SELECT r.value INTO prev FROM public.hc_pilot_rpm_readings r
      WHERE r.enrollment_id = NEW.enrollment_id AND r.kind = 'weight' AND r.taken_at < NEW.taken_at AND r.id <> NEW.id
      ORDER BY r.taken_at DESC LIMIT 1;
    IF prev IS NOT NULL AND NEW.value - prev >= e.weight_gain_lb THEN
      parts := parts || format('Weight is up %s lb since the previous reading (limit %s lb)', round(NEW.value - prev, 1), e.weight_gain_lb);
    END IF;
  END IF;
  IF NEW.pulse IS NOT NULL THEN
    IF NEW.pulse > e.pulse_high THEN parts := parts || format('Pulse %s is above the limit of %s', NEW.pulse, e.pulse_high); END IF;
    IF NEW.pulse < e.pulse_low THEN parts := parts || format('Pulse %s is below the limit of %s', NEW.pulse, e.pulse_low); END IF;
  END IF;
  IF cardinality(parts) > 0 THEN
    INSERT INTO public.hc_pilot_rpm_alerts(clinic_id, enrollment_id, patient_id, reading_id, kind, detail)
    VALUES (NEW.clinic_id, NEW.enrollment_id, NEW.patient_id, NEW.id, 'out_of_range', array_to_string(parts, '; '));
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER hc_pilot_rpm_readings_alert AFTER INSERT ON public.hc_pilot_rpm_readings
  FOR EACH ROW EXECUTE FUNCTION public.hc_pilot_rpm_readings_alert();

-- Alert responses only step open -> acknowledged -> resolved; resolving needs a written response.
CREATE OR REPLACE FUNCTION public.hc_pilot_rpm_alerts_validate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.clinic_id <> OLD.clinic_id OR NEW.enrollment_id <> OLD.enrollment_id OR NEW.patient_id <> OLD.patient_id
     OR NEW.reading_id IS DISTINCT FROM OLD.reading_id OR NEW.kind <> OLD.kind OR NEW.detail <> OLD.detail OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'Only the response to an alert can change';
  END IF;
  IF OLD.status = 'resolved' THEN RAISE EXCEPTION 'This alert is already resolved'; END IF;
  IF NEW.status = 'acknowledged' AND OLD.status = 'open' THEN
    NEW.acknowledged_by := auth.uid(); NEW.acknowledged_at := now();
    NEW.response_note := NULL; NEW.resolved_by := NULL; NEW.resolved_at := NULL;
  ELSIF NEW.status = 'resolved' THEN
    NEW.response_note := trim(coalesce(NEW.response_note, ''));
    IF length(NEW.response_note) < 5 OR NOT public.hc_pilot_rcm_text_ok(NEW.response_note) THEN
      RAISE EXCEPTION 'Write what was done (5 to 200 characters, no Social Security numbers)';
    END IF;
    NEW.acknowledged_by := coalesce(OLD.acknowledged_by, auth.uid()); NEW.acknowledged_at := coalesce(OLD.acknowledged_at, now());
    NEW.resolved_by := auth.uid(); NEW.resolved_at := now();
  ELSE
    RAISE EXCEPTION 'An alert can only be acknowledged, then resolved';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER hc_pilot_rpm_alerts_validate BEFORE UPDATE ON public.hc_pilot_rpm_alerts
  FOR EACH ROW EXECUTE FUNCTION public.hc_pilot_rpm_alerts_validate();

-- Staff time: personal minutes only, with the required statement; never automated activity.
CREATE OR REPLACE FUNCTION public.hc_pilot_rpm_time_logs_validate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e public.hc_pilot_rpm_enrollments;
BEGIN
  SELECT * INTO e FROM public.hc_pilot_rpm_enrollments WHERE id = NEW.enrollment_id;
  IF e.id IS NULL OR e.clinic_id <> NEW.clinic_id OR e.patient_id <> NEW.patient_id THEN RAISE EXCEPTION 'This time entry does not match the enrollment'; END IF;
  IF NOT public.hc_pilot_rcm_patient_ok(NEW.clinic_id, NEW.patient_id) THEN RAISE EXCEPTION 'Monitoring time is for made-up test patients in this clinic only'; END IF;
  IF NEW.alert_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.hc_pilot_rpm_alerts a WHERE a.id = NEW.alert_id AND a.enrollment_id = NEW.enrollment_id) THEN
    RAISE EXCEPTION 'That alert belongs to a different patient';
  END IF;
  IF NEW.minutes NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'Minutes must be between 1 and 120'; END IF;
  IF NEW.activity NOT IN ('data_review','patient_call','care_plan','device_help') THEN RAISE EXCEPTION 'Choose what the time was spent on'; END IF;
  IF NEW.performed_on > current_date + 1 OR NEW.performed_on < current_date - 60 THEN RAISE EXCEPTION 'The date must be within the last 60 days'; END IF;
  IF NEW.attested IS NOT TRUE THEN RAISE EXCEPTION 'Confirm that you personally spent this time'; END IF;
  NEW.note := nullif(trim(coalesce(NEW.note, '')), '');
  IF NOT public.hc_pilot_rcm_text_ok(NEW.note) THEN RAISE EXCEPTION 'Notes must be 200 characters or less with no Social Security numbers'; END IF;
  NEW.created_by := auth.uid(); NEW.created_at := now();
  NEW.is_sample := coalesce(current_setting('hc.rpm_loader', true), '') = '1';
  RETURN NEW;
END $$;
CREATE TRIGGER hc_pilot_rpm_time_logs_validate BEFORE INSERT ON public.hc_pilot_rpm_time_logs
  FOR EACH ROW EXECUTE FUNCTION public.hc_pilot_rpm_time_logs_validate();

REVOKE EXECUTE ON FUNCTION public.hc_pilot_rpm_enrollments_validate(), public.hc_pilot_rpm_readings_validate(), public.hc_pilot_rpm_readings_alert(),
  public.hc_pilot_rpm_alerts_validate(), public.hc_pilot_rpm_time_logs_validate() FROM PUBLIC, anon, authenticated;

-- Staff-triggered check: one alert per quiet stretch of 3+ days without a home reading.
CREATE OR REPLACE FUNCTION public.hc_pilot_rpm_flag_missed(_clinic uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e record; last_at timestamptz; n int := 0;
BEGIN
  IF NOT public.hc_has_clinic_role(_clinic, ARRAY['owner','doctor','nurse']) THEN RAISE EXCEPTION 'Clinical staff only'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('hc_pilot_rpm:' || _clinic::text));
  FOR e IN SELECT en.id, en.patient_id, en.created_at FROM public.hc_pilot_rpm_enrollments en
           WHERE en.clinic_id = _clinic AND en.status = 'active' AND public.hc_pilot_rcm_patient_ok(_clinic, en.patient_id) LOOP
    SELECT coalesce(max(r.taken_at), e.created_at) INTO last_at FROM public.hc_pilot_rpm_readings r WHERE r.enrollment_id = e.id;
    IF last_at < now() - interval '3 days' AND NOT EXISTS (
      SELECT 1 FROM public.hc_pilot_rpm_alerts a WHERE a.enrollment_id = e.id AND a.kind = 'missed_readings' AND a.created_at > last_at) THEN
      INSERT INTO public.hc_pilot_rpm_alerts(clinic_id, enrollment_id, patient_id, kind, detail)
      VALUES (_clinic, e.id, e.patient_id, 'missed_readings', format('No home reading for %s days', floor(extract(epoch FROM now() - last_at) / 86400)::int));
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $$;

-- Counts only (no readings) so billing staff can track the month without opening charts.
CREATE OR REPLACE FUNCTION public.hc_pilot_rpm_summary(_clinic uuid, _from date, _to date, _tz text DEFAULT 'UTC')
RETURNS TABLE(enrollment_id uuid, patient_id uuid, status text, program text, started_on date, education_on date, reading_days integer, staff_minutes integer, open_alerts integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
#variable_conflict use_column
DECLARE tz text := 'UTC';
BEGIN
  IF NOT public.hc_has_clinic_role(_clinic, ARRAY['owner','doctor','nurse','biller']) THEN RAISE EXCEPTION 'Clinic clinical or billing staff only'; END IF;
  IF _from IS NULL OR _to IS NULL OR _to < _from OR _to - _from > 62 THEN RAISE EXCEPTION 'Choose a period of up to two months'; END IF;
  IF EXISTS (SELECT 1 FROM pg_timezone_names z WHERE z.name = _tz) THEN tz := _tz; END IF;
  RETURN QUERY
  SELECT e.id, e.patient_id, e.status, e.program, (e.created_at AT TIME ZONE tz)::date, e.education_on,
    (SELECT count(DISTINCT (r.taken_at AT TIME ZONE tz)::date)::int FROM public.hc_pilot_rpm_readings r
       WHERE r.enrollment_id = e.id AND (r.taken_at AT TIME ZONE tz)::date BETWEEN _from AND _to),
    (SELECT coalesce(sum(t.minutes), 0)::int FROM public.hc_pilot_rpm_time_logs t
       WHERE t.enrollment_id = e.id AND t.performed_on BETWEEN _from AND _to),
    (SELECT count(*)::int FROM public.hc_pilot_rpm_alerts a WHERE a.enrollment_id = e.id AND a.status <> 'resolved')
  FROM public.hc_pilot_rpm_enrollments e
  WHERE e.clinic_id = _clinic AND public.hc_pilot_rcm_patient_ok(_clinic, e.patient_id)
  ORDER BY e.created_at;
END $$;

-- Owner/doctor button: fictional monitoring history for up to three of the clinic's sample patients.
CREATE OR REPLACE FUNCTION public.hc_pilot_rpm_load_samples(_clinic uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p record; n int := 0; eid uuid; d int; day0 timestamptz := date_trunc('day', now());
BEGIN
  IF NOT public.hc_has_clinic_role(_clinic, ARRAY['owner','doctor']) THEN RAISE EXCEPTION 'Only the clinic owner or a doctor can load sample monitoring data'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('hc_pilot_rpm:' || _clinic::text));
  IF EXISTS (SELECT 1 FROM public.hc_pilot_rpm_enrollments WHERE clinic_id = _clinic) THEN
    RAISE EXCEPTION 'Sample monitoring data loads only before anyone is enrolled';
  END IF;
  PERFORM set_config('hc.rpm_loader', '1', true);
  FOR p IN SELECT id FROM public.hc_pilot_patients WHERE clinic_id = _clinic AND is_sample AND NOT is_real AND archived_at IS NULL ORDER BY last_name, first_name LIMIT 3 LOOP
    n := n + 1;
    INSERT INTO public.hc_pilot_rpm_enrollments(clinic_id, patient_id, program, devices, consent_on, education_on,
      sys_high, sys_low, dia_high, dia_low, pulse_high, pulse_low, glucose_high, glucose_low, spo2_low, weight_gain_lb)
    VALUES (_clinic, p.id,
      CASE n WHEN 1 THEN 'hypertension' WHEN 2 THEN 'diabetes' ELSE 'heart_failure' END,
      CASE n WHEN 1 THEN ARRAY['blood_pressure'] WHEN 2 THEN ARRAY['glucose'] ELSE ARRAY['weight','blood_pressure'] END,
      current_date - 21, current_date - 21, 160, 90, 100, 50, 120, 45, 250, 70, 90, 3)
    RETURNING id INTO eid;
    IF n = 1 THEN
      FOR d IN REVERSE 20..1 LOOP
        CONTINUE WHEN d IN (7, 13);
        INSERT INTO public.hc_pilot_rpm_readings(clinic_id, enrollment_id, patient_id, kind, value, value2, pulse, taken_at)
        VALUES (_clinic, eid, p.id, 'blood_pressure', CASE WHEN d = 2 THEN 172 ELSE 128 + (d * 7 % 15) END,
          CASE WHEN d = 2 THEN 98 ELSE 78 + (d * 3 % 9) END, 68 + (d * 5 % 12), day0 - make_interval(days => d) + interval '13 hours');
      END LOOP;
      INSERT INTO public.hc_pilot_rpm_time_logs(clinic_id, enrollment_id, patient_id, minutes, activity, performed_on, attested, note)
      VALUES (_clinic, eid, p.id, 15, 'data_review', current_date - 9, true, 'Sample entry'),
             (_clinic, eid, p.id, 10, 'patient_call', current_date - 2, true, 'Sample entry');
    ELSIF n = 2 THEN
      FOR d IN REVERSE 12..1 LOOP
        CONTINUE WHEN d IN (5, 9, 10);
        INSERT INTO public.hc_pilot_rpm_readings(clinic_id, enrollment_id, patient_id, kind, value, taken_at)
        VALUES (_clinic, eid, p.id, 'glucose', CASE WHEN d = 1 THEN 62 ELSE 110 + (d * 11 % 40) END, day0 - make_interval(days => d) + interval '13 hours');
      END LOOP;
      INSERT INTO public.hc_pilot_rpm_time_logs(clinic_id, enrollment_id, patient_id, minutes, activity, performed_on, attested, note)
      VALUES (_clinic, eid, p.id, 10, 'data_review', current_date - 4, true, 'Sample entry');
    ELSE
      FOR d IN REVERSE 16..5 LOOP
        INSERT INTO public.hc_pilot_rpm_readings(clinic_id, enrollment_id, patient_id, kind, value, taken_at)
        VALUES (_clinic, eid, p.id, 'weight', CASE WHEN d = 6 THEN 188.6 WHEN d = 5 THEN 188.2 ELSE 184.0 + (d % 3) * 0.4 END, day0 - make_interval(days => d) + interval '13 hours');
      END LOOP;
    END IF;
  END LOOP;
  PERFORM set_config('hc.rpm_loader', '', true);
  RETURN n;
END $$;

REVOKE EXECUTE ON FUNCTION public.hc_pilot_rpm_flag_missed(uuid), public.hc_pilot_rpm_summary(uuid, date, date, text), public.hc_pilot_rpm_load_samples(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hc_pilot_rpm_flag_missed(uuid), public.hc_pilot_rpm_summary(uuid, date, date, text), public.hc_pilot_rpm_load_samples(uuid) TO authenticated;