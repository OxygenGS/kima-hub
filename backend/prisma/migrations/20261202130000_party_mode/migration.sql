-- Party mode: guests holding a host's join link request songs for the host's queue.
-- Additive only: two new tables and one enum. Only the sha256 of a join token is stored.
CREATE TYPE "PartyRequestStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'QUEUED');

CREATE TABLE "party_sessions" (
    "id" TEXT NOT NULL,
    "hostUserId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "name" TEXT,
    "requireApproval" BOOLEAN NOT NULL DEFAULT true,
    "maxPendingPerGuest" INTEGER NOT NULL DEFAULT 3,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "party_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "party_requests" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "guestId" TEXT NOT NULL,
    "guestName" TEXT,
    "trackId" TEXT NOT NULL,
    "status" "PartyRequestStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),
    CONSTRAINT "party_requests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "party_sessions_tokenHash_key" ON "party_sessions"("tokenHash");
CREATE INDEX "party_sessions_hostUserId_closedAt_idx" ON "party_sessions"("hostUserId", "closedAt");
CREATE INDEX "party_requests_sessionId_status_idx" ON "party_requests"("sessionId", "status");
CREATE INDEX "party_requests_sessionId_guestId_idx" ON "party_requests"("sessionId", "guestId");

-- Not expressible in the Prisma schema: at most one open party per host, and one
-- live (pending or accepted) request per song per party. The service relies on both.
CREATE UNIQUE INDEX "party_sessions_one_open_per_host" ON "party_sessions"("hostUserId") WHERE "closedAt" IS NULL;
CREATE UNIQUE INDEX "party_requests_live_track_key" ON "party_requests"("sessionId", "trackId") WHERE "status" IN ('PENDING', 'ACCEPTED');

ALTER TABLE "party_sessions" ADD CONSTRAINT "party_sessions_hostUserId_fkey"
    FOREIGN KEY ("hostUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "party_requests" ADD CONSTRAINT "party_requests_sessionId_fkey"
    FOREIGN KEY ("sessionId") REFERENCES "party_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "party_requests" ADD CONSTRAINT "party_requests_trackId_fkey"
    FOREIGN KEY ("trackId") REFERENCES "Track"("id") ON DELETE CASCADE ON UPDATE CASCADE;
