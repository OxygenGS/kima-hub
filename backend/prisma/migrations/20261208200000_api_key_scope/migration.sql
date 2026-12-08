-- Existing keys keep the rights they had.
ALTER TABLE "ApiKey" ADD COLUMN "scope" TEXT NOT NULL DEFAULT 'full';

-- Except the keys the Kima Hub Android app obtained before the server kept a scope: only that app
-- calls itself "android", and it never uses an administrator route.
UPDATE "ApiKey" SET "scope" = 'app' WHERE "clientType" = 'android';
