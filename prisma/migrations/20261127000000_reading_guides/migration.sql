CREATE TYPE "ReadingPriority" AS ENUM ('ESSENTIAL', 'FURTHER');

CREATE TABLE "ReadingGuide" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(100) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "introduction" TEXT NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "ReadingGuide_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ReadingGuideStep" (
    "id" UUID NOT NULL,
    "guideId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "introduction" TEXT NOT NULL,
    CONSTRAINT "ReadingGuideStep_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ReadingGuideStep_guideId_fkey" FOREIGN KEY ("guideId") REFERENCES "ReadingGuide"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "ReadingGuideEntry" (
    "id" UUID NOT NULL,
    "stepId" UUID NOT NULL,
    "entityId" UUID,
    "position" INTEGER NOT NULL,
    "priority" "ReadingPriority" NOT NULL,
    "reason" TEXT NOT NULL,
    CONSTRAINT "ReadingGuideEntry_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ReadingGuideEntry_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "ReadingGuideStep"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReadingGuideEntry_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ReadingGuide_slug_key" ON "ReadingGuide"("slug");
CREATE UNIQUE INDEX "ReadingGuideStep_guideId_position_key" ON "ReadingGuideStep"("guideId", "position");
CREATE UNIQUE INDEX "ReadingGuideEntry_stepId_position_key" ON "ReadingGuideEntry"("stepId", "position");
CREATE INDEX "ReadingGuideEntry_entityId_idx" ON "ReadingGuideEntry"("entityId");
