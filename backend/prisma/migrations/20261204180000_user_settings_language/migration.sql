-- Optional interface language chosen by the user; NULL means no account preference.
ALTER TABLE "UserSettings" ADD COLUMN "language" TEXT;
