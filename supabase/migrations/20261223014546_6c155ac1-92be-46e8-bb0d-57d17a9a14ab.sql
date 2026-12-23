-- Suspended administrators cannot manage suspensions, and nobody can change their own.
DROP POLICY IF EXISTS "Admins can manage suspensions" ON public.account_suspensions;
CREATE POLICY "Active admins manage others' suspensions" ON public.account_suspensions
  FOR ALL TO authenticated
  USING (public.is_active_admin(auth.uid()) AND user_id IS DISTINCT FROM auth.uid())
  WITH CHECK (public.is_active_admin(auth.uid()) AND user_id IS DISTINCT FROM auth.uid());

-- Only current administrators can change where admin digests are sent.
DROP POLICY IF EXISTS "Admins can update their own preferences" ON public.admin_notification_preferences;
CREATE POLICY "Admins can update their own preferences" ON public.admin_notification_preferences
  FOR UPDATE TO authenticated
  USING (auth.uid() = admin_user_id AND public.is_admin_secure())
  WITH CHECK (auth.uid() = admin_user_id AND public.is_admin_secure());

-- Members create invitations but can no longer edit them afterwards (the app never did);
-- only the server marks them sent, so a sent invitation cannot be reset and re-sent.
DROP POLICY IF EXISTS "Users can update their own invitations" ON public.business_invitations;