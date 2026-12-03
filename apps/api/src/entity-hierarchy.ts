import type { AdminEntityDetail, AdminParentChange, EntityHierarchy } from '@hesta-codex/shared'
import { addRevision, EditorialError, editorialSelect, nextUpdatedAt } from './admin/editorial.js'
import { readAdminEntity } from './admin/store.js'
import { Prisma, type PrismaClient } from './prisma-client/client.ts'
import { publicEntity } from './store.js'

type QueryClient = Pick<Prisma.TransactionClient, '$queryRaw'>
type HierarchyRow = { id: string; slug: string; title: string; summary: string | null; distance: number }

export interface EntityHierarchyService {
  read(id: string, scope: 'public' | 'admin'): Promise<EntityHierarchy>
  move(slug: string, input: AdminParentChange, editorLabel: string): Promise<AdminEntityDetail>
}

export async function readEntityHierarchy(db: QueryClient, id: string, scope: 'public' | 'admin'): Promise<EntityHierarchy> {
  const visible = scope === 'public'
    ? Prisma.sql`AND e."status" = ${publicEntity.status}::"EditorialStatus" AND e."visibility" = ${publicEntity.visibility}::"Visibility"`
    : Prisma.empty
  const rows = await db.$queryRaw<HierarchyRow[]>`
    WITH RECURSIVE subject AS (
      SELECT e.id, e."parentId" FROM "Entity" e WHERE e.id = ${id}::uuid ${visible}
    ), ancestors AS (
      SELECT e.id, e."parentId", e.slug, e.title, 1 AS distance, ARRAY[s.id, e.id] AS visited
      FROM subject s JOIN "Entity" e ON e.id = s."parentId"
      WHERE e.id <> s.id ${visible}
      UNION ALL
      SELECT e.id, e."parentId", e.slug, e.title, a.distance + 1, array_append(a.visited, e.id)
      FROM ancestors a JOIN "Entity" e ON e.id = a."parentId"
      WHERE e.id <> ALL(a.visited) ${visible}
    )
    SELECT id, slug, title, NULL::text AS summary, distance FROM ancestors
    UNION ALL
    SELECT e.id, e.slug, e.title, e.summary, 0 AS distance
    FROM subject s JOIN "Entity" e ON e."parentId" = s.id
    WHERE e.id <> s.id ${visible}
    ORDER BY distance DESC, title, id
  `
  const result: EntityHierarchy = { ancestors: [], subpages: [] }
  for (const { id, slug, title, summary, distance } of rows) {
    if (distance) result.ancestors.push({ id, slug, title })
    else result.subpages.push({ id, slug, title, summary })
  }
  return result
}

export async function assertAvailableParent(db: Pick<Prisma.TransactionClient, 'entity'>, parentId: string): Promise<void> {
  const parent = await db.entity.findUnique({ where: { id: parentId }, select: { status: true } })
  if (!parent || parent.status === 'ARCHIVED') {
    throw new EditorialError(409, 'PARENT_UNAVAILABLE', 'Choisissez une fiche parente existante et non archivée.')
  }
}

function parentModified() {
  return new EditorialError(409, 'PARENT_MODIFIED', 'Le rattachement a changé. Rechargez la fiche avant de réessayer.')
}

async function assertNoCycle(db: QueryClient, childId: string, parentId: string) {
  const [result] = await db.$queryRaw<Array<{ cycle: boolean }>>`
    WITH RECURSIVE parents AS (
      SELECT id, "parentId" FROM "Entity" WHERE id = ${parentId}::uuid
      UNION
      SELECT e.id, e."parentId" FROM "Entity" e JOIN parents p ON e.id = p."parentId"
    )
    SELECT EXISTS (SELECT 1 FROM parents WHERE id = ${childId}::uuid) AS cycle
  `
  if (result?.cycle) throw new EditorialError(409, 'PARENT_CYCLE', 'Une fiche ne peut pas être rattachée à elle-même ou à l’une de ses sous-fiches.')
}

export function createPrismaEntityHierarchy(prisma: PrismaClient): EntityHierarchyService {
  return {
    read: (id, scope) => readEntityHierarchy(prisma, id, scope),
    async move(slug, { parentId, expectedParentId }, editorLabel) {
      try {
        return await prisma.$transaction(async tx => {
          const current = await tx.entity.findUnique({ where: { slug }, select: editorialSelect })
          if (!current) throw new EditorialError(404, 'NOT_FOUND', 'Fiche introuvable.')
          if (current.status === 'ARCHIVED') throw new EditorialError(409, 'INVALID_STATUS', 'Une fiche archivée est en lecture seule.')
          if (current.parentId !== expectedParentId) throw parentModified()
          if (current.parentId !== parentId) {
            if (parentId) {
              await assertAvailableParent(tx, parentId)
              await assertNoCycle(tx, current.id, parentId)
            }
            const updated = await tx.entity.update({
              where: { id: current.id },
              data: { parentId, updatedAt: nextUpdatedAt(current.updatedAt) },
              select: editorialSelect,
            })
            await addRevision(tx, updated, editorLabel, parentId ? 'Fiche parente modifiée' : 'Fiche remise à la racine')
          }
          const detail = await readAdminEntity(tx, slug)
          if (!detail) throw parentModified()
          return { ...detail, hierarchy: await readEntityHierarchy(tx, current.id, 'admin') }
        }, { isolationLevel: 'Serializable' })
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2003', 'P2025', 'P2034'].includes(error.code)) {
          throw parentModified()
        }
        throw error
      }
    },
  }
}
