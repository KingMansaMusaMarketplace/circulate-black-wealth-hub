CREATE TABLE public.kayla_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  goal text NOT NULL,
  for_client boolean NOT NULL DEFAULT false,
  title text,
  status text NOT NULL DEFAULT 'planning',
  steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  current_step integer NOT NULL DEFAULT 0,
  attempts integer NOT NULL DEFAULT 0,
  step_started_at timestamptz,
  deliverable text,
  sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  review jsonb,
  note text,
  owner_note text,
  decided_by uuid,
  decided_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.kayla_projects TO authenticated;
GRANT ALL ON public.kayla_projects TO service_role;

ALTER TABLE public.kayla_projects ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view team projects"
ON public.kayla_projects FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

CREATE INDEX idx_kayla_projects_status ON public.kayla_projects (status, created_at DESC);

CREATE OR REPLACE FUNCTION public.kayla_projects_validate()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status NOT IN ('planning','running','ready','needs_eyes','approved','dismissed','failed') THEN
    RAISE EXCEPTION 'Unknown project status %', NEW.status;
  END IF;
  IF length(btrim(NEW.goal)) < 20 OR length(NEW.goal) > 1500 THEN
    RAISE EXCEPTION 'The job description must be 20 to 1500 characters.';
  END IF;
  NEW.owner_note := nullif(left(btrim(coalesce(NEW.owner_note, '')), 300), '');
  NEW.updated_at := now();
  RETURN NEW;
END $$;

CREATE TRIGGER kayla_projects_validate
BEFORE INSERT OR UPDATE ON public.kayla_projects
FOR EACH ROW EXECUTE FUNCTION public.kayla_projects_validate();