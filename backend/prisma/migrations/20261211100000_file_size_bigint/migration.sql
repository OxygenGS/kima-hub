-- A song or podcast episode file can pass 2 GiB (a long hi-res WAV or DSF, a long episode). A 32-bit size
-- refused the row, so the song never appeared and the episode was not stored.
ALTER TABLE "Track" ALTER COLUMN "fileSize" SET DATA TYPE BIGINT;
ALTER TABLE "PodcastEpisode" ALTER COLUMN "fileSize" SET DATA TYPE BIGINT;
-- The DJ cue remembers the size of the file it measured, and is compared with the song's.
ALTER TABLE "TrackDjCue" ALTER COLUMN "sourceSize" SET DATA TYPE BIGINT;
