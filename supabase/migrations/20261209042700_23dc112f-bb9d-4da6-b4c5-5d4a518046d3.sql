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
    body := jsonb_build_object('action', 'prepare', 'sourceType', TG_ARGV[0], 'sourceId', NEW.id),
    timeout_milliseconds := 90000
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE LOG 'kayla_client_intake_notify failed: %', SQLERRM;
  RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.kayla_client_intake_notify() FROM PUBLIC, anon, authenticated;