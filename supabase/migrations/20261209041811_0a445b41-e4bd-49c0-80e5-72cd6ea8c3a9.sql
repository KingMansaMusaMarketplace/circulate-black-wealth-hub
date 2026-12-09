CREATE TABLE public.kayla_client_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type text NOT NULL CHECK (source_type IN ('business_signup','contact_enquiry','founding_clinic')),
  source_id uuid NOT NULL,
  client_name text,
  client_email text,
  client_message text,
  subject text,
  draft_body text,
  checklist jsonb NOT NULL DEFAULT '[]'::jsonb,
  team jsonb NOT NULL DEFAULT '[]'::jsonb,
  review jsonb,
  status text NOT NULL DEFAULT 'preparing' CHECK (status IN ('preparing','ready','needs_eyes','not_prepared','approved','dismissed')),
  note text,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_type, source_id)
);
CREATE INDEX kayla_client_drafts_status_idx ON public.kayla_client_drafts (status, created_at DESC);

GRANT SELECT ON public.kayla_client_drafts TO authenticated;
GRANT ALL ON public.kayla_client_drafts TO service_role;

ALTER TABLE public.kayla_client_drafts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view client drafts"
ON public.kayla_client_drafts FOR SELECT TO authenticated
USING (public.is_admin_secure());

CREATE TRIGGER update_kayla_client_drafts_updated_at
BEFORE UPDATE ON public.kayla_client_drafts
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- When a real person signs up or sends an enquiry, ask Kayla's team to prepare a draft.
-- Never blocks the sign-up or enquiry: any failure here is logged and ignored.
CREATE OR REPLACE FUNCTION public.kayla_client_intake_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_ARGV[0] = 'business_signup' THEN
    -- Skip extra locations and listings added by administrators or imports.
    IF NEW.parent_business_id IS NOT NULL OR NEW.owner_id IS NULL
       OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = NEW.owner_id AND r.role = 'admin') THEN
      RETURN NEW;
    END IF;
  END IF;

  PERFORM net.http_post(
    url := 'https://agoclnqfyinwjxdmjnns.supabase.co/functions/v1/kayla-client-intake',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'CRON_SECRET' LIMIT 1)
    ),
    body := jsonb_build_object('action', 'prepare', 'sourceType', TG_ARGV[0], 'sourceId', NEW.id)
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE LOG 'kayla_client_intake_notify failed: %', SQLERRM;
  RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.kayla_client_intake_notify() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER kayla_intake_on_contact
AFTER INSERT ON public.contact_submissions
FOR EACH ROW EXECUTE FUNCTION public.kayla_client_intake_notify('contact_enquiry');

CREATE TRIGGER kayla_intake_on_founding_clinic
AFTER INSERT ON public.hc_founding_clinics
FOR EACH ROW EXECUTE FUNCTION public.kayla_client_intake_notify('founding_clinic');

CREATE TRIGGER kayla_intake_on_business
AFTER INSERT ON public.businesses
FOR EACH ROW EXECUTE FUNCTION public.kayla_client_intake_notify('business_signup');