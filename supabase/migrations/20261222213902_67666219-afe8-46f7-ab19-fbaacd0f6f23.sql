DROP POLICY IF EXISTS "Signed-in users can read marketing materials" ON storage.objects;

CREATE POLICY "Signed-in users can read listed marketing materials"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'marketing-materials'
  AND (
    public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
    OR (
      (SELECT auth.uid()) IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.marketing_materials m
        WHERE m.is_active = true
          AND (m.file_path = storage.objects.name OR m.thumbnail_path = storage.objects.name)
      )
    )
  )
);