-- Google Cast speakers an admin added by address (server-side casting).
CREATE TABLE "CastDevice" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "host" TEXT NOT NULL,
    "port" INTEGER NOT NULL DEFAULT 8009,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CastDevice_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CastDevice_host_key" ON "CastDevice"("host");
