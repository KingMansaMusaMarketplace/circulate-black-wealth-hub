UPDATE public.kayla_event_queue
SET status = 'expired',
    processed_at = now(),
    error_message = 'Expired without processing: event was more than 24 hours old'
WHERE status = 'pending'
  AND created_at < now() - interval '24 hours';

CREATE OR REPLACE FUNCTION public.claim_kayla_events(batch_size integer DEFAULT 50)
RETURNS SETOF public.kayla_event_queue
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  UPDATE public.kayla_event_queue
  SET status = 'processing'
  WHERE id IN (
    SELECT id FROM public.kayla_event_queue
    WHERE status IN ('pending', 'failed')
      AND retry_count < 3
      AND created_at >= now() - interval '24 hours'
    ORDER BY created_at ASC
    FOR UPDATE SKIP LOCKED
    LIMIT batch_size
  )
  RETURNING *;
$function$;

REVOKE ALL ON FUNCTION public.claim_kayla_events(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_kayla_events(integer) TO service_role;
