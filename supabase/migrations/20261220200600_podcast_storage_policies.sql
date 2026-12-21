-- ============================================================================
-- generated-podcasts: scoped uploads and no public listing.
--
-- Any signed-in user could upload anything, of any size or type, to any path in
-- this public bucket -- including into another user's folder -- and the
-- "Anyone can view" SELECT policy let anonymous callers LIST the bucket, which
-- exposes every user's UUID (objects live under <user_id>/). Playback does not
-- need a SELECT policy at all: the app stores and plays the public object URL,
-- which a public bucket serves without RLS.
-- ============================================================================

DROP POLICY IF EXISTS "Authenticated users can upload podcast audio" ON storage.objects;
CREATE POLICY "Authenticated users can upload podcast audio"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'generated-podcasts' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Anyone can view generated podcast audio" ON storage.objects;
DROP POLICY IF EXISTS "Users can view their own podcast audio" ON storage.objects;
CREATE POLICY "Users can view their own podcast audio"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'generated-podcasts' AND (storage.foldername(name))[1] = auth.uid()::text);

-- A 16-minute 24 kHz mono WAV is ~46 MB; the route writes audio/wav.
UPDATE storage.buckets
   SET file_size_limit = 52428800,
       allowed_mime_types = ARRAY['audio/wav', 'audio/x-wav', 'audio/mpeg']
 WHERE id = 'generated-podcasts';
