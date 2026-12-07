-- Which kind of client uses a key ("android", "desktop") and its version, as the client itself
-- reports them in X-Kima-Client. NULL for every key that never said: Subsonic clients, scripts.
ALTER TABLE "ApiKey" ADD COLUMN "clientType" TEXT;
ALTER TABLE "ApiKey" ADD COLUMN "clientVersion" TEXT;
