-- "May keep music offline": whether an installed app may keep music on the device for listening
-- without a connection. On for every existing and new account; an administrator can turn it off
-- per user. The apps follow it; the server's own download permissions are unchanged.
ALTER TABLE "User" ADD COLUMN "canKeepOffline" BOOLEAN NOT NULL DEFAULT true;
