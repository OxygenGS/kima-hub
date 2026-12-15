-- The person's own AcoustID key, sent with every lookup next to the application key (required by
-- AcoustID from 2027-01-01). Stored encrypted like the other credentials; empty until someone sets it.
ALTER TABLE "SystemSettings" ADD COLUMN "acoustidUserKey" TEXT;
