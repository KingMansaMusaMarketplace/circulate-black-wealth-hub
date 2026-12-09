ALTER TABLE public.kayla_benchmark_runs
  ADD COLUMN IF NOT EXISTS trial_model text,
  ADD COLUMN IF NOT EXISTS trial_seat text;

ALTER TABLE public.kayla_benchmark_runs DROP CONSTRAINT IF EXISTS kayla_benchmark_runs_kind_check;
ALTER TABLE public.kayla_benchmark_runs
  ADD CONSTRAINT kayla_benchmark_runs_kind_check
  CHECK (kind = ANY (ARRAY['manual'::text, 'daily'::text, 'weekly'::text, 'trial'::text, 'model_trial'::text]));

CREATE TABLE public.kayla_model_trials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seat text NOT NULL,
  current_model text NOT NULL,
  candidate_model text NOT NULL,
  source text NOT NULL DEFAULT 'manual',
  status text NOT NULL DEFAULT 'queued',
  case_ids uuid[] NOT NULL DEFAULT '{}',
  baseline_run_id uuid,
  candidate_run_id uuid,
  verdict text,
  summary jsonb,
  note text,
  decision text,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.kayla_model_trials TO authenticated;
GRANT ALL ON public.kayla_model_trials TO service_role;

ALTER TABLE public.kayla_model_trials ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view model trials"
ON public.kayla_model_trials FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.kayla_model_trials_validate()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.seat NOT IN ('quick', 'deep') THEN RAISE EXCEPTION 'invalid seat'; END IF;
  IF NEW.source NOT IN ('manual', 'quarterly') THEN RAISE EXCEPTION 'invalid source'; END IF;
  IF NEW.status NOT IN ('queued', 'baseline', 'candidate', 'finished', 'failed') THEN RAISE EXCEPTION 'invalid status'; END IF;
  IF NEW.verdict IS NOT NULL AND NEW.verdict NOT IN ('better', 'same', 'worse', 'inconclusive') THEN RAISE EXCEPTION 'invalid verdict'; END IF;
  IF NEW.decision IS NOT NULL AND NEW.decision NOT IN ('switched', 'declined', 'undone') THEN RAISE EXCEPTION 'invalid decision'; END IF;
  IF NEW.decision = 'switched' AND NEW.verdict IS DISTINCT FROM 'better' THEN RAISE EXCEPTION 'only a model that scored better can be switched to'; END IF;
  IF length(NEW.current_model) > 120 OR length(NEW.candidate_model) > 120 THEN RAISE EXCEPTION 'model name too long'; END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

CREATE TRIGGER kayla_model_trials_validate
BEFORE INSERT OR UPDATE ON public.kayla_model_trials
FOR EACH ROW EXECUTE FUNCTION public.kayla_model_trials_validate();

-- One comparison is in progress at a time, so the two test runs never compete.
CREATE UNIQUE INDEX kayla_model_trials_one_active
  ON public.kayla_model_trials ((true)) WHERE status IN ('baseline', 'candidate');
-- A model is tried once per job against the model in use.
CREATE UNIQUE INDEX kayla_model_trials_once
  ON public.kayla_model_trials (seat, current_model, candidate_model) WHERE status <> 'failed';
CREATE INDEX kayla_model_trials_created ON public.kayla_model_trials (created_at DESC);

SELECT cron.schedule(
  'kayla-model-check-quarterly',
  '0 13 1 1,4,7,10 *',
  $cron$
  select net.http_post(
    url := 'https://agoclnqfyinwjxdmjnns.supabase.co/functions/v1/kayla-model-check',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'CRON_SECRET' limit 1)),
    body := '{"action":"quarterly"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $cron$
);