CREATE TABLE public.subscription_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_type text NOT NULL,
  subtype text,
  payload jsonb NOT NULL,
  processed_at timestamp with time zone NOT NULL DEFAULT now(),
  source text NOT NULL,
  environment text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

GRANT SELECT ON public.subscription_notifications TO authenticated;
GRANT ALL ON public.subscription_notifications TO service_role;

ALTER TABLE public.subscription_notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Administrators can review Apple subscription notifications"
ON public.subscription_notifications
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER update_subscription_notifications_updated_at
BEFORE UPDATE ON public.subscription_notifications
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX IF NOT EXISTS apple_subscriptions_original_transaction_id_idx
ON public.apple_subscriptions (original_transaction_id);