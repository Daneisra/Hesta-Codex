CREATE TABLE "DiscordLoreAnnouncement" (
    "id" BIGSERIAL NOT NULL,
    "changes" JSONB NOT NULL,
    "pingRole" BOOLEAN NOT NULL DEFAULT false,
    "availableAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "failedAt" TIMESTAMPTZ(3),
    CONSTRAINT "DiscordLoreAnnouncement_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "DiscordLoreAnnouncement_failedAt_availableAt_id_idx"
    ON "DiscordLoreAnnouncement" ("failedAt", "availableAt", "id");
