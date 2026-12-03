ALTER TABLE "Entity" ADD COLUMN "parentId" UUID;

CREATE INDEX "Entity_parentId_idx" ON "Entity"("parentId");

ALTER TABLE "Entity"
    ADD CONSTRAINT "Entity_parentId_fkey" FOREIGN KEY ("parentId")
        REFERENCES "Entity"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    ADD CONSTRAINT "Entity_parent_not_self" CHECK ("parentId" <> "id");
