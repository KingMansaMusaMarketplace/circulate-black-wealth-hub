CREATE INDEX IF NOT EXISTS idx_user_favorites_business_id ON public.user_favorites (business_id);
DROP POLICY "Users view own favorites" ON public.user_favorites;
DROP POLICY "Users add own favorites" ON public.user_favorites;
DROP POLICY "Users remove own favorites" ON public.user_favorites;
CREATE POLICY "Users view own favorites" ON public.user_favorites FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "Users add own favorites" ON public.user_favorites FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users remove own favorites" ON public.user_favorites FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);