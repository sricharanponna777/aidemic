-- ============================================================================
-- Storage for the recordings of a language mock's Listening paper.
--
-- PRIVATE, and with no object policies at all: only the service role reads or
-- writes it. A recording is the spoken form of its question's transcript, which
-- is the answer key of a listening question, so a student must never be able to
-- list the bucket or fetch a recording of a paper before it is opened. The
-- mocks route writes the files when it generates the paper
-- (src/lib/mocks/listening.ts), and /api/mocks/audio streams one to its owner
-- once the paper has started or been printed.
--
-- Path layout: <user_id>/<run_id>/<question_index>.wav
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'mock-audio',
  'mock-audio',
  false,
  20971520, -- 20 MB; a dictation of five sentences, read three times each, is about 6 MB of WAV
  ARRAY['audio/wav']
)
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;
