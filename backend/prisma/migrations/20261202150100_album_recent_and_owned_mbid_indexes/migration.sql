-- Additive indexes for two hot reads; both tables are small, so plain CREATE INDEX:
-- * Album(location, lastSynced DESC): the home page's "recently added" and Subsonic
--   getAlbumList2 type=newest read library albums newest-first.
-- * OwnedAlbum(rgMbid): the album list's owned filter asks whether a release group is
--   owned with EXISTS on rgMbid; the primary key leads with artistId, so it cannot serve it.
CREATE INDEX IF NOT EXISTS "Album_location_lastSynced_idx" ON "Album"("location", "lastSynced" DESC);
CREATE INDEX IF NOT EXISTS "OwnedAlbum_rgMbid_idx" ON "OwnedAlbum"("rgMbid");
