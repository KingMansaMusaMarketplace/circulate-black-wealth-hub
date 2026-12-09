CREATE TABLE public.kayla_agent_outcomes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_name text NOT NULL,
  work_type text NOT NULL,
  work_label text NOT NULL,
  source_table text NOT NULL,
  source_id uuid NOT NULL,
  decision text NOT NULL,
  owner_note text,
  decided_at timestamptz NOT NULL DEFAULT now(),
  result text NOT NULL DEFAULT 'pending',
  result_label text,
  result_checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.kayla_agent_outcomes TO authenticated;
GRANT ALL ON public.kayla_agent_outcomes TO service_role;

ALTER TABLE public.kayla_agent_outcomes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view agent outcomes"
ON public.kayla_agent_outcomes FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

CREATE INDEX idx_kayla_agent_outcomes_agent ON public.kayla_agent_outcomes (agent_name, decided_at DESC);
CREATE INDEX idx_kayla_agent_outcomes_pending ON public.kayla_agent_outcomes (decided_at) WHERE result = 'pending';

CREATE OR REPLACE FUNCTION public.kayla_agent_outcomes_validate()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.decision NOT IN ('approved', 'dismissed', 'redone') THEN
    RAISE EXCEPTION 'Unknown decision %', NEW.decision;
  END IF;
  IF NEW.result NOT IN ('pending', 'achieved', 'no_result', 'not_applicable') THEN
    RAISE EXCEPTION 'Unknown result %', NEW.result;
  END IF;
  NEW.owner_note := nullif(left(btrim(coalesce(NEW.owner_note, '')), 300), '');
  NEW.updated_at := now();
  RETURN NEW;
END $$;

CREATE TRIGGER kayla_agent_outcomes_validate
BEFORE INSERT OR UPDATE ON public.kayla_agent_outcomes
FOR EACH ROW EXECUTE FUNCTION public.kayla_agent_outcomes_validate();

CREATE OR REPLACE FUNCTION public.get_agent_results()
RETURNS TABLE(agent_name text, decided integer, approved integer, sent_back integer, dismissed integer,
              achieved integer, waiting integer, no_result integer, last_decided timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Administrators only'; END IF;
  RETURN QUERY
  SELECT o.agent_name,
    count(*)::int,
    count(*) FILTER (WHERE o.decision = 'approved')::int,
    count(*) FILTER (WHERE o.decision = 'redone')::int,
    count(*) FILTER (WHERE o.decision = 'dismissed')::int,
    count(*) FILTER (WHERE o.decision = 'approved' AND o.result = 'achieved')::int,
    count(*) FILTER (WHERE o.decision = 'approved' AND o.result = 'pending')::int,
    count(*) FILTER (WHERE o.decision = 'approved' AND o.result = 'no_result')::int,
    max(o.decided_at)
  FROM public.kayla_agent_outcomes o
  GROUP BY o.agent_name
  ORDER BY o.agent_name;
END $$;

REVOKE EXECUTE ON FUNCTION public.get_agent_results() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_agent_results() TO authenticated, service_role;