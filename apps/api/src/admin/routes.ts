import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import { linkSuggestionBatchLimit, publicationBatchLimit } from '@hesta-codex/shared'
import { EditorialStatus, EntityKind, Visibility } from '../prisma-client/enums.ts'
import { adminSession } from '../auth/routes.js'
import type { EditorialService } from './editorial.js'
import type { EvidenceAddService } from './evidence-add.js'
import { evidenceAddSchema } from './evidence-add-validation.js'
import type { ManualService } from './manual.js'
import { manualCreateSchema, sourceLookupSchema } from './manual-validation.js'
import type { ManualRelationService } from './manual-relations.js'
import { manualRelationSchema } from './manual-relations-validation.js'
import type { ProvenanceService } from './provenance.js'
import { evidencePatchSchema, relationPatchSchema, relationWorkflowSchema, sourcePatchSchema } from './provenance-validation.js'
import type { AdminStore } from './store.js'
import type { GraphStore } from '../graph.js'
import type { ReferenceService } from '../obsidian-references.js'
import type { QualificationService } from '../reference-qualification.js'
import type { EntityDeletionService } from './entity-deletion.js'
import { patchSchema, validationMessage, workflowSchema } from './validation.js'
import { createIngestionAdminRouter, type IngestionAdminStore } from '../ingestion/admin.js'
import type { EditorialSuggestionService } from '../editorial-suggestions.js'
import type { PublicationBatchService } from './publication-batch.js'
import type { EntityHierarchyService } from '../entity-hierarchy.js'

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const filtersSchema = z.strictObject({
  status: z.enum(EditorialStatus).optional(),
  visibility: z.enum(Visibility).optional(),
  kind: z.enum(EntityKind).optional(),
  q: z.string().trim().min(2).max(100).optional(),
  page: z.string().regex(/^[1-9]\d{0,3}$/).transform(Number).optional().default(1),
})

function validSlug(slug: string | undefined): slug is string {
  return !!slug && slug.length <= 200 && slugPattern.test(slug)
}

function editorLabel(response: { locals: Record<string, unknown> }): string {
  const actor = adminSession(response)
  return (actor.displayName?.trim() || actor.username).replace(/[\r\n]/g, ' ')
}

export function createAdminRouter(store: AdminStore, editorial: EditorialService,
  provenance?: ProvenanceService, manual?: ManualService, manualRelations?: ManualRelationService,
  evidenceAdd?: EvidenceAddService, graph?: GraphStore, ingestion?: IngestionAdminStore, references?: ReferenceService,
  qualification?: QualificationService, deletion?: EntityDeletionService, suggestions?: EditorialSuggestionService, publication?: PublicationBatchService,
  hierarchy?: EntityHierarchyService) {
  const router = Router()
  if (publication) {
    const selection = z.strictObject({ entityIds: z.array(z.uuid().transform(value => value.toLowerCase())).min(1).max(publicationBatchLimit)
      .refine(ids => new Set(ids).size === ids.length), includeRelations: z.boolean(), targetVisibility: z.enum(Visibility).optional() })
    const approval = selection.extend({ fingerprint: z.string().regex(/^[a-f0-9]{64}$/), confirm: z.literal(true), confirmPublic: z.boolean() })
    router.get('/publication-batches/candidates', async (_request, response) => { response.json(await publication.candidates()) })
    router.post('/publication-batches/preview', async (request, response) => {
      const parsed = selection.safeParse(request.body)
      if (!parsed.success) { response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Sélection de fiches invalide.' } }); return }
      response.json(await publication.preview(parsed.data))
    })
    router.post('/publication-batches/apply', async (request, response) => {
      const parsed = approval.safeParse(request.body)
      if (!parsed.success) { response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Bilan récent et confirmation requis.' } }); return }
      response.json(await publication.apply(parsed.data, editorLabel(response)))
    })
  }
  if (suggestions) {
    router.get('/editorial-suggestions/vocabulary', async (_request, response) => { response.json(await suggestions.vocabulary()) })
    const draftSchema = z.strictObject({ entityId: z.uuid().nullable(), title: z.string().max(200), bodyMarkdown: z.string().max(100000),
      aliases: z.array(z.string().max(200)).max(30), tags: z.array(z.string().max(100)).max(30) })
    router.post('/editorial-suggestions/terms', async (request, response) => {
      const parsed = draftSchema.safeParse(request.body)
      if (!parsed.success) { response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Brouillon invalide.' } }); return }
      response.json(await suggestions.terms(parsed.data))
    })
    const scanSchema = z.strictObject({ page: z.number().int().min(1).max(9999).default(1) })
    router.post('/link-suggestions/scan', async (request, response) => {
      const parsed = scanSchema.safeParse(request.body)
      if (!parsed.success) { response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Paramètres de scan invalides.' } }); return }
      response.json(await suggestions.scan(parsed.data.page))
    })
    const applySchema = z.strictObject({ id: z.string().regex(/^[a-f0-9]{64}$/), fingerprint: z.string().regex(/^[a-f0-9]{64}$/), confirm: z.literal(true) })
    router.post('/link-suggestions/apply', async (request, response) => {
      const parsed = applySchema.safeParse(request.body)
      if (!parsed.success) { response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Aperçu récent et confirmation requis.' } }); return }
      response.json(await suggestions.apply(parsed.data, { discordId: adminSession(response).discordId, label: editorLabel(response) }))
    })
    const batchSchema = z.strictObject({ ids: z.array(z.string().regex(/^[a-f0-9]{64}$/)).min(1).max(linkSuggestionBatchLimit)
      .refine(ids => new Set(ids).size === ids.length), fingerprint: z.string().regex(/^[a-f0-9]{64}$/), confirm: z.literal(true) })
    router.post('/link-suggestions/apply-batch', async (request, response) => {
      const parsed = batchSchema.safeParse(request.body)
      if (!parsed.success) { response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Sélection, aperçu récent et confirmation requis (30 connexions maximum).' } }); return }
      response.json(await suggestions.applyBatch(parsed.data, { discordId: adminSession(response).discordId, label: editorLabel(response) }))
    })
  }
  if (deletion) {
    router.get('/entities/:slug/deletion', async (request, response) => {
      if (!validSlug(request.params.slug)) {
        response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Slug invalide.' } }); return
      }
      response.json(await deletion.preview(request.params.slug))
    })
    const deletionSchema = z.strictObject({ entityId: z.uuid().transform(value => value.toLowerCase()),
      fingerprint: z.string().regex(/^[a-f0-9]{64}$/), confirm: z.literal(true) })
    router.delete('/entities/:slug', async (request, response) => {
      const parsed = deletionSchema.safeParse(request.body)
      if (!validSlug(request.params.slug) || !parsed.success) {
        response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Suppression invalide : confirmation et bilan récents requis.' } }); return
      }
      await deletion.remove(request.params.slug, parsed.data)
      response.status(204).end()
    })
  }
  if (qualification) {
    const identity = z.uuid().transform(value => value.toLowerCase())
    const qualificationFilters = z.strictObject({
      q: z.string().trim().min(1).max(100).optional(), state: z.enum(['PENDING', 'QUALIFIED', 'IGNORED']).optional(),
      kind: z.enum(EntityKind).optional(), sourceId: identity.optional(), entityId: identity.optional(),
      direction: z.enum(['all', 'incoming', 'outgoing']).optional(), sort: z.enum(['mentions', 'name', 'state']).optional(),
      page: z.string().regex(/^[1-9]\d{0,3}$/).transform(Number).default(1),
      view: z.enum(['references', 'diagnostics']).optional(),
    }).refine(input => !input.direction || input.direction === 'all' || !!input.entityId)
    router.get('/reference-qualifications', async (request, response) => {
      const parsed = qualificationFilters.safeParse(request.query)
      if (!parsed.success) { response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Filtres de qualification invalides.' } }); return }
      response.json(await qualification.list(parsed.data))
    })
    const decisionSchema = z.strictObject({ fromEntityId: identity, toEntityId: identity, fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
      expectedDecisionRevision: identity.nullable(), ignore: z.boolean() })
    router.post('/reference-qualifications/decision', async (request, response) => {
      const parsed = decisionSchema.safeParse(request.body)
      if (!parsed.success) { response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Décision invalide.' } }); return }
      await qualification.decide(parsed.data, { discordId: adminSession(response).discordId, label: editorLabel(response) })
      response.status(204).end()
    })
  }
  if (ingestion) router.use('/ingestion', createIngestionAdminRouter(ingestion))

  if (graph) router.get('/graph', async (_request, response) => {
    response.json(await graph.adminGraph())
  })

  router.get('/stats', async (_request, response) => {
    response.json(await store.getStats())
  })

  router.get('/entities', async (request, response) => {
    const parsed = filtersSchema.safeParse(request.query)
    if (!parsed.success) {
      response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Filtres admin invalides' } })
      return
    }
    response.json(await store.listEntities(parsed.data))
  })

  if (manual) {
    router.get('/sources', async (request, response) => {
      const parsed = sourceLookupSchema.safeParse(request.query)
      if (!parsed.success) {
        response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Recherche de sources invalide.' } })
        return
      }
      response.json(await manual.listSources(parsed.data))
    })

    router.post('/entities', async (request, response) => {
      const parsed = manualCreateSchema.safeParse(request.body)
      if (!parsed.success) {
        const issues = parsed.error.issues.flatMap((issue) => issue.code === 'unrecognized_keys'
          ? issue.keys.map((key) => ({ path: [...issue.path, key].join('.'), message: 'Champ inconnu' }))
          : [{ path: issue.path.join('.'), message: issue.message }])
        response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Création invalide.', issues } })
        return
      }
      const created = await manual.create(parsed.data, editorLabel(response), adminSession(response).discordId)
      response.status(201).json(created)
    })
  }

  if (manualRelations) {
    router.get('/relation-types', async (_request, response) => {
      response.json(await manualRelations.listTypes())
    })
    router.post('/relations', async (request, response) => {
      const parsed = manualRelationSchema.safeParse(request.body)
      if (!parsed.success) {
        const issues = parsed.error.issues.flatMap((issue) => issue.code === 'unrecognized_keys'
          ? issue.keys.map((key) => ({ path: [...issue.path, key].join('.'), message: 'Champ inconnu' }))
          : [{ path: issue.path.join('.'), message: issue.message }])
        response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Relation invalide.', issues } })
        return
      }
      response.status(201).json(await manualRelations.create(parsed.data))
    })
  }

  if (evidenceAdd) {
    const parseProof = (body: unknown, response: Response) => {
      const parsed = evidenceAddSchema.safeParse(body)
      if (parsed.success) return parsed.data
      const issues = parsed.error.issues.flatMap((issue) => issue.code === 'unrecognized_keys'
        ? issue.keys.map((key) => ({ path: [...issue.path, key].join('.'), message: 'Champ inconnu' }))
        : [{ path: issue.path.join('.'), message: issue.message }])
      response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Preuve invalide.', issues } })
      return null
    }
    router.post('/entities/:slug/evidence', async (request, response) => {
      const slug = request.params.slug
      if (!validSlug(slug)) {
        response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Slug invalide' } })
        return
      }
      const input = parseProof(request.body, response)
      if (input) response.status(201).json(await evidenceAdd.toEntity(slug, input))
    })
    router.post('/relations/:id/evidence', async (request, response) => {
      const id = request.params.id
      if (typeof id !== 'string' || !z.uuid().safeParse(id).success) {
        response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Identifiant invalide' } })
        return
      }
      const input = parseProof(request.body, response)
      if (input) response.status(201).json(await evidenceAdd.toRelation(id, input))
    })
  }

  router.get('/entities/:slug', async (request, response) => {
    const slug = request.params.slug
    if (!validSlug(slug)) {
      response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Slug invalide' } })
      return
    }
    const entity = await store.getEntity(slug, request.headers['x-hesta-relation-evidence'] === 'defer')
    if (!entity) {
      response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Fiche introuvable' } })
      return
    }
    const [obsidianReferences, entityHierarchy] = await Promise.all([
      qualification ? qualification.detail(entity.id, entity.updatedAt) : references?.detail(entity.id, entity.updatedAt),
      hierarchy?.read(entity.id, 'admin'),
    ])
    response.json({ ...entity, ...(obsidianReferences ? { obsidianReferences } : {}),
      ...(entityHierarchy ? { hierarchy: entityHierarchy } : {}) })
  })

  if (store.getRelationEvidence) router.get('/relations/:id/evidence', async (request, response) => {
    if (!z.uuid().safeParse(request.params.id).success) {
      response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Identifiant invalide.' } }); return
    }
    const evidence = await store.getRelationEvidence!(request.params.id)
    if (evidence === null) { response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Relation introuvable.' } }); return }
    response.json({ evidence })
  })

  if (hierarchy) {
    const parentId = z.uuid().transform(id => id.toLowerCase()).nullable()
    const parentChange = z.strictObject({ parentId, expectedParentId: parentId })
    router.patch('/entities/:slug/parent', async (request, response) => {
      const slug = request.params.slug
      const parsed = parentChange.safeParse(request.body)
      if (!validSlug(slug) || !parsed.success) {
        response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Rattachement invalide.' } })
        return
      }
      response.json(await hierarchy.move(slug, parsed.data, editorLabel(response)))
    })
  }

  router.patch('/entities/:slug', async (request, response) => {
    if (!validSlug(request.params.slug)) {
      response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Slug invalide' } })
      return
    }
    const parsed = patchSchema.safeParse(request.body)
    if (!parsed.success) {
      response.status(400).json({ error: { code: 'INVALID_REQUEST', message: validationMessage(parsed.error) } })
      return
    }
    response.json(await editorial.patch(request.params.slug, parsed.data, editorLabel(response), adminSession(response).discordId))
  })

  router.post('/entities/:slug/publish', async (request, response) => {
    if (!validSlug(request.params.slug)) {
      response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Slug invalide' } })
      return
    }
    const parsed = workflowSchema.safeParse(request.body)
    if (!parsed.success) {
      response.status(400).json({ error: { code: 'INVALID_REQUEST', message: validationMessage(parsed.error) } })
      return
    }
    response.json(await editorial.publish(request.params.slug, parsed.data, editorLabel(response)))
  })

  router.post('/entities/:slug/unpublish', async (request, response) => {
    if (!validSlug(request.params.slug)) {
      response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Slug invalide' } })
      return
    }
    const parsed = workflowSchema.safeParse(request.body)
    if (!parsed.success) {
      response.status(400).json({ error: { code: 'INVALID_REQUEST', message: validationMessage(parsed.error) } })
      return
    }
    response.json(await editorial.unpublish(request.params.slug, parsed.data, editorLabel(response)))
  })

  if (provenance) {
    const uuid = z.uuid()
    const mutation = <T>(schema: z.ZodType<T>, action: (id: string, input: T) => Promise<unknown>) =>
      async (request: Request, response: Response) => {
        const id = request.params.id
        if (typeof id !== 'string' || !uuid.safeParse(id).success) {
          response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Identifiant invalide' } })
          return
        }
        const parsed = schema.safeParse(request.body)
        if (!parsed.success) {
          response.status(400).json({ error: { code: 'INVALID_REQUEST', message: validationMessage(parsed.error) } })
          return
        }
        response.json(await action(id, parsed.data))
      }
    router.patch('/relations/:id', mutation(relationPatchSchema, (id, input) => provenance.patchRelation(id, input)))
    router.post('/relations/:id/publish', mutation(relationWorkflowSchema,
      (id, input) => provenance.publishRelation(id, input)))
    router.post('/relations/:id/unpublish', mutation(relationWorkflowSchema,
      (id, input) => provenance.unpublishRelation(id, input)))
    router.patch('/sources/:id', mutation(sourcePatchSchema, (id, input) => provenance.patchSource(id, input)))
    router.patch('/evidence/:id', mutation(evidencePatchSchema, (id, input) => provenance.patchEvidence(id, input)))
  }

  return router
}
