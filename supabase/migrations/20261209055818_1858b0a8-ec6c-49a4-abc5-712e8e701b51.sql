CREATE TABLE public.company_library (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic text NOT NULL,
  fact text NOT NULL,
  category text NOT NULL DEFAULT 'company',
  audience text NOT NULL DEFAULT 'public',
  status text NOT NULL DEFAULT 'draft',
  approved_by uuid,
  approved_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_library TO authenticated;
GRANT ALL ON public.company_library TO service_role;

ALTER TABLE public.company_library ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage the company library"
ON public.company_library FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE INDEX idx_company_library_status ON public.company_library (status, category);

CREATE OR REPLACE FUNCTION public.company_library_validate()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.topic := btrim(NEW.topic);
  NEW.fact := btrim(NEW.fact);
  IF length(NEW.topic) < 3 OR length(NEW.topic) > 120 THEN RAISE EXCEPTION 'The topic must be 3 to 120 characters.'; END IF;
  IF length(NEW.fact) < 5 OR length(NEW.fact) > 800 THEN RAISE EXCEPTION 'The fact must be 5 to 800 characters.'; END IF;
  IF NEW.category NOT IN ('company','products','pricing','clinical','people','brand','agreements') THEN RAISE EXCEPTION 'Unknown category %', NEW.category; END IF;
  IF NEW.audience NOT IN ('public','internal') THEN RAISE EXCEPTION 'Unknown audience %', NEW.audience; END IF;
  IF NEW.status NOT IN ('draft','approved','retired') THEN RAISE EXCEPTION 'Unknown status %', NEW.status; END IF;
  IF NEW.status = 'approved' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'approved') THEN
    NEW.approved_at := now();
    NEW.approved_by := auth.uid();
  END IF;
  IF TG_OP = 'INSERT' AND NEW.created_by IS NULL THEN NEW.created_by := auth.uid(); END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

CREATE TRIGGER company_library_validate
BEFORE INSERT OR UPDATE ON public.company_library
FOR EACH ROW EXECUTE FUNCTION public.company_library_validate();

INSERT INTO public.company_library (topic, fact, category, audience, status) VALUES
  ('Headquarters and phone', '1325.AI headquarters: 1000 E. 111th St., Suite 1100, Chicago, Illinois 60628. Phone: 1-312-900-6004.', 'company', 'public', 'approved'),
  ('Company email', 'Partner@1325.AI is the only public company email address. There is no contact@, business@, support@ or partners@ address.', 'company', 'public', 'approved'),
  ('The Agentic team', 'The team is always described as "42 Agentic AI Employees", led by Kayla, across 6 departments. The word "Agentic" is never dropped.', 'brand', 'public', 'draft'),
  ('Value wording', 'Describe the value as "~4 Roles Covered", with savings of $20,450 a month and a 68x return. Never say "FTEs Replaced".', 'brand', 'public', 'draft'),
  ('Brand name', 'Lead with 1325.AI as the product name. Mansa Musa Marketplace is the parent brand and is mentioned only when natural, never alone.', 'brand', 'public', 'draft'),
  ('Clinical product name and status', 'The product is named "1325 Clinical EMR / EHR". It is in private preview with sample data only. It is in development and is not yet complete or certified.', 'clinical', 'public', 'draft'),
  ('Founding Clinic list', 'The Founding Clinic list is free and non-binding. No deposits are taken. Clinics should not email patient information.', 'clinical', 'public', 'draft'),
  ('Leadership titles', 'Thomas D. Bowling is Founder, Chairman & CEO. Lisa Cooper Gavin is President. Maurice G. Howard is Chief Technology Officer. Clarence Smith is VP of Sales. Dr. Brandon Jones is Chief Grants Officer.', 'people', 'internal', 'draft');