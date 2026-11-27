import { Router, type Response } from 'express'
import { z } from 'zod'
import {
  readingGuideLimits as limits,
  type AdminReadingGuide,
  type AdminReadingGuideSummary,
  type ReadingGuide,
  type ReadingGuideInput,
  type ReadingGuideSummary,
} from '@hesta-codex/shared'
import { Prisma, type PrismaClient } from './prisma-client/client.ts'
import { EditorialError } from './admin/editorial.js'
import { publicEntity } from './store.js'

const slugSchema = z.string().max(limits.slug).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const editorialText = z.string().trim().refine(value => !value.includes('\0') && !/[\uD800-\uDFFF]/u.test(value))
const guideSchema = z.strictObject({
  slug: slugSchema,
  title: editorialText.min(1).max(limits.title),
  introduction: editorialText.max(limits.introduction),
  steps: z.array(z.strictObject({
    title: editorialText.min(1).max(limits.title),
    introduction: editorialText.max(limits.introduction),
    readings: z.array(z.strictObject({
      entityId: z.uuid().transform(id => id.toLowerCase()).nullable(),
      priority: z.enum(['ESSENTIAL', 'FURTHER']),
      reason: editorialText.min(1).max(limits.reason),
    })).max(limits.readingsPerStep),
  })).max(limits.steps),
}).refine(guide => {
  const ids = guide.steps.flatMap(step => step.readings.flatMap(reading => reading.entityId ? [reading.entityId] : []))
  return ids.length === new Set(ids).size
})

const versionSchema = z.number().int().min(1).max(2147483646)
const saveSchema = z.strictObject({ version: versionSchema, guide: guideSchema })
const publicationSchema = z.strictObject({ version: versionSchema, published: z.boolean() })

const summarySelect = { title: true, slug: true, introduction: true } as const
const entitySelect = { id: true, title: true, slug: true, status: true, visibility: true } as const
const readingSelect = { priority: true, reason: true, entity: { select: entitySelect } } as const
const stepSelect = {
  title: true,
  introduction: true,
  readings: { orderBy: { position: 'asc' }, select: readingSelect },
} as const
const detailSelect = {
  ...summarySelect, published: true, version: true,
  steps: { orderBy: { position: 'asc' }, select: stepSelect },
} as const
const publicReading = { entity: { is: publicEntity } } as const
const publicStep = { readings: { some: publicReading } } as const

function isPublic(entity: { status: string; visibility: string }): boolean {
  return entity.status === publicEntity.status && entity.visibility === publicEntity.visibility
}

function toAdmin(guide: Prisma.ReadingGuideGetPayload<{ select: typeof detailSelect }>): AdminReadingGuide {
  return {
    ...guide,
    steps: guide.steps.map(step => ({
      ...step,
      readings: step.readings.map(({ entity, priority, reason }) => ({
        priority,
        reason,
        entity: entity && { id: entity.id, title: entity.title, slug: entity.slug, available: isPublic(entity) },
      })),
    })),
  }
}

function createSteps(input: ReadingGuideInput): Prisma.ReadingGuideStepCreateWithoutGuideInput[] {
  return input.steps.map(({ title, introduction, readings }, position) => ({
    title, introduction, position,
    readings: { createMany: { data: readings.map((reading, position) => ({ ...reading, position })) } },
  }))
}

function guideSlug(value: string): string {
  const parsed = slugSchema.safeParse(value)
  if (!parsed.success) throw new EditorialError(404, 'NOT_FOUND', 'Parcours introuvable.')
  return parsed.data
}

function notFound(response: Response) {
  return response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Parcours introuvable.' } })
}

async function writeGuide<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') throw new EditorialError(409, 'GUIDE_SLUG_TAKEN', 'Cette adresse est déjà utilisée par un autre parcours.')
      if (error.code === 'P2003') throw new EditorialError(409, 'GUIDE_READING_MISSING', 'Une fiche sélectionnée a été supprimée. Rechargez le parcours avant de réessayer.')
      if (error.code === 'P2025') throw new EditorialError(409, 'GUIDE_CHANGED', 'Le parcours a changé. Rechargez-le avant de réessayer.')
    }
    throw error
  }
}

export function createPublicReadingGuideRouter(prisma: PrismaClient) {
  const router = Router()
  router.use((_request, response, next) => {
    response.setHeader('Cache-Control', 'no-store')
    next()
  })
  router.get('/', async (_request, response) => {
    const guides: ReadingGuideSummary[] = await prisma.readingGuide.findMany({
      where: { published: true, steps: { some: publicStep } },
      select: summarySelect,
      orderBy: { slug: 'asc' },
    })
    response.json(guides)
  })
  router.get('/:slug', async (request, response) => {
    const guide = await prisma.readingGuide.findUnique({
      where: { slug: guideSlug(request.params.slug), published: true },
      select: {
        ...summarySelect,
        steps: {
          ...detailSelect.steps, where: publicStep,
          select: { ...stepSelect, readings: { ...stepSelect.readings, where: publicReading } },
        },
      },
    })
    if (!guide) return notFound(response)
    const { steps, ...summary } = guide
    const result: ReadingGuide = {
      ...summary,
      steps: steps.flatMap(step => {
        const readings = step.readings.flatMap(({ entity, priority, reason }) =>
          entity && isPublic(entity) ? [{ entity: { slug: entity.slug, title: entity.title }, priority, reason }] : [])
        return readings.length ? [{ title: step.title, introduction: step.introduction, readings }] : []
      }),
    }
    if (!result.steps.length) return notFound(response)
    response.json(result)
  })
  return router
}

export function createAdminReadingGuideRouter(prisma: PrismaClient) {
  const router = Router()
  router.get('/', async (_request, response) => {
    const guides: AdminReadingGuideSummary[] = await prisma.readingGuide.findMany({
      select: { ...summarySelect, published: true },
      orderBy: { slug: 'asc' },
    })
    response.json(guides)
  })
  router.get('/:slug', async (request, response) => {
    const guide = await prisma.readingGuide.findUnique({ where: { slug: guideSlug(request.params.slug) }, select: detailSelect })
    if (!guide) return notFound(response)
    response.json(toAdmin(guide))
  })
  router.post('/', async (request, response) => {
    const parsed = guideSchema.safeParse(request.body)
    if (!parsed.success) throw new EditorialError(400, 'INVALID_REQUEST', 'Vérifiez l’adresse, les titres, les limites et les lectures en double.')
    const { slug, title, introduction } = parsed.data
    const guide = await writeGuide(() => prisma.readingGuide.create({
      data: { slug, title, introduction, steps: { create: createSteps(parsed.data) } },
      select: detailSelect,
    }))
    response.status(201).json(toAdmin(guide))
  })
  router.post('/:slug/save', async (request, response) => {
    const slug = guideSlug(request.params.slug)
    const parsed = saveSchema.safeParse(request.body)
    if (!parsed.success || parsed.data.guide.slug !== slug) {
      throw new EditorialError(400, 'INVALID_REQUEST', 'Vérifiez les titres, les limites et les lectures en double.')
    }
    const { version, guide: input } = parsed.data
    const guide = await writeGuide(() => prisma.$transaction(async tx => {
      const updated = await tx.readingGuide.update({
        where: { slug, version },
        data: { title: input.title, introduction: input.introduction, version: { increment: 1 } },
        select: { id: true },
      })
      await tx.readingGuideStep.deleteMany({ where: { guideId: updated.id } })
      return tx.readingGuide.update({
        where: { id: updated.id },
        data: { steps: { create: createSteps(input) } },
        select: detailSelect,
      })
    }))
    response.json(toAdmin(guide))
  })
  router.post('/:slug/publication', async (request, response) => {
    const slug = guideSlug(request.params.slug)
    const parsed = publicationSchema.safeParse(request.body)
    if (!parsed.success) throw new EditorialError(400, 'INVALID_REQUEST', 'Demande de publication invalide.')
    const { version, published } = parsed.data
    const guide = await writeGuide(() => prisma.$transaction(async tx => {
      const updated = await tx.readingGuide.update({
        where: { slug, version },
        data: { published, version: { increment: 1 } },
        select: detailSelect,
      })
      if (published && !updated.steps.some(step => step.readings.some(({ entity }) => entity && isPublic(entity)))) {
        throw new EditorialError(409, 'GUIDE_EMPTY', 'Ajoutez au moins une fiche publique et publiée avant de publier ce parcours.')
      }
      return updated
    }))
    response.json(toAdmin(guide))
  })
  return router
}
