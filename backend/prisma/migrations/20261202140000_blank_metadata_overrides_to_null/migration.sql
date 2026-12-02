-- A blank metadata override means "no override". The editor used to store "" when
-- a field was cleared; the web showed that as an empty name while SQL COALESCE and
-- Subsonic fell back to the canonical value. Store such overrides as NULL.
UPDATE "Artist" SET "displayName" = NULL WHERE "displayName" IS NOT NULL AND btrim("displayName") = '';
UPDATE "Artist" SET "userSummary" = NULL WHERE "userSummary" IS NOT NULL AND btrim("userSummary") = '';
UPDATE "Album" SET "displayTitle" = NULL WHERE "displayTitle" IS NOT NULL AND btrim("displayTitle") = '';
UPDATE "Track" SET "displayTitle" = NULL WHERE "displayTitle" IS NOT NULL AND btrim("displayTitle") = '';
