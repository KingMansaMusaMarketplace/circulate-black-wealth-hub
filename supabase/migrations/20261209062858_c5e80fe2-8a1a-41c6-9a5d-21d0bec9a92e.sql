CREATE OR REPLACE FUNCTION public.kayla_model_trials_validate()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.seat NOT IN ('quick', 'deep') THEN RAISE EXCEPTION 'invalid seat'; END IF;
  IF NEW.source NOT IN ('manual', 'quarterly') THEN RAISE EXCEPTION 'invalid source'; END IF;
  IF NEW.status NOT IN ('queued', 'baseline', 'candidate', 'finished', 'failed') THEN RAISE EXCEPTION 'invalid status'; END IF;
  IF NEW.verdict IS NOT NULL AND NEW.verdict NOT IN ('better', 'same', 'worse', 'inconclusive') THEN RAISE EXCEPTION 'invalid verdict'; END IF;
  IF NEW.decision IS NOT NULL AND NEW.decision NOT IN ('switched', 'declined', 'undone') THEN RAISE EXCEPTION 'invalid decision'; END IF;
  IF NEW.decision IN ('switched', 'undone') AND (NEW.verdict IS NULL OR NEW.verdict NOT IN ('better', 'same')) THEN
    RAISE EXCEPTION 'only a model that scored better, or the same, can be switched to';
  END IF;
  IF length(NEW.current_model) > 120 OR length(NEW.candidate_model) > 120 THEN RAISE EXCEPTION 'model name too long'; END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;