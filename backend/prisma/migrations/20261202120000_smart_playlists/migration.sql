-- Additive columns for rule-based (smart) playlists.
-- A playlist whose "smartRules" is non-null is smart: its items are recomputed
-- from the rules and materialized into the ordinary "PlaylistItem" rows, so
-- every existing reader keeps working. Existing playlists stay NULL (ordinary).
ALTER TABLE "Playlist" ADD COLUMN "smartRules" JSONB;
ALTER TABLE "Playlist" ADD COLUMN "smartRefreshedAt" TIMESTAMP(3);
