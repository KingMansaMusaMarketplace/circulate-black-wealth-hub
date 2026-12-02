DO $fix$
DECLARE definition text; old_block text; new_block text;
BEGIN
 SELECT pg_get_functiondef('clinical_private.hc_pilot_submit_checkin(uuid,jsonb,text,text,boolean)'::regprocedure) INTO definition;
 IF strpos(definition,'jsonb_object_keys(_details))<>10')=0 THEN RAISE EXCEPTION 'Expected field validation not found'; END IF;
 EXECUTE replace(definition,'jsonb_object_keys(_details))<>10','jsonb_object_keys(_details))<>9');
 SELECT pg_get_functiondef('clinical_private.hc_pilot_review_checkin(uuid,text,timestamptz,text)'::regprocedure) INTO definition;
 old_block:=$old$ PERFORM 1 FROM public.hc_pilot_appointments a WHERE a.id=c.appointment_id AND a.status='scheduled' AND a.starts_at>now() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Appointment changed; this submission cannot be accepted'; END IF;$old$;
 new_block:=$new$ IF _decision='accepted' THEN
 PERFORM 1 FROM public.hc_pilot_appointments a WHERE a.id=c.appointment_id AND a.status='scheduled' AND a.starts_at>now() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Appointment changed; this submission cannot be accepted'; END IF;
 END IF;$new$;
 IF strpos(definition,old_block)=0 THEN RAISE EXCEPTION 'Expected appointment review guard not found'; END IF;
 EXECUTE replace(definition,old_block,new_block);
END $fix$;