CREATE TABLE "LibraryRevision" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "edits" INTEGER NOT NULL DEFAULT 0,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LibraryRevision_pkey" PRIMARY KEY ("id")
);
