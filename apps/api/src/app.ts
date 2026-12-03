import express, { type ErrorRequestHandler, type Router } from 'express'
import type { HealthResponse } from '@hesta-codex/shared'
import { EntityKind } from './prisma-client/enums.ts'
import { createAdminRouter } from './admin/routes.js'
import type { AdminStore } from './admin/store.js'
import { EditorialError, type EditorialService } from './admin/editorial.js'
import type { EvidenceAddService } from './admin/evidence-add.js'
import type { ManualService } from './admin/manual.js'
import type { ManualRelationService } from './admin/manual-relations.js'
import type { ProvenanceService } from './admin/provenance.js'
import { createAuthRouter, requireAdmin, requireSameOrigin, type AuthDependencies } from './auth/routes.js'
import type { CodexStore, EntityFilters } from './store.js'
import type { GraphStore } from './graph.js'
import type { IngestionAdminStore } from './ingestion/admin.js'
import type { ReferenceService } from './obsidian-references.js'
import type { QualificationService } from './reference-qualification.js'
import type { EntityDeletionService } from './admin/entity-deletion.js'
import { imageReadRouter, imageUploadRouter, type ImageService } from './images.js'
import type { EditorialSuggestionService } from './editorial-suggestions.js'
import type { PublicationBatchService } from './admin/publication-batch.js'
import { publicWikiView } from './public-wiki.js'
import type { EntityHierarchyService } from './entity-hierarchy.js'

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const entityKinds = new Set<string>(Object.values(EntityKind))

class BadRequestError extends Error {}

function parseEntityFilters(query: Record<string, unknown>): EntityFilters {
  const unknownKey = Object.keys(query).find((key) => key !== 'kind' && key !== 'q')
  if (unknownKey) throw new BadRequestError(`Unknown query parameter: ${unknownKey}`)

  const filters: EntityFilters = {}
  if (query.kind !== undefined) {
    if (typeof query.kind !== 'string' || !entityKinds.has(query.kind)) {
      throw new BadRequestError('kind must be a valid EntityKind')
    }
    filters.kind = query.kind as EntityKind
  }
  if (query.q !== undefined) {
    if (typeof query.q !== 'string' || query.q.trim().length < 2 || query.q.trim().length > 100) {
      throw new BadRequestError('q must contain 2 to 100 characters')
    }
    filters.q = query.q.trim()
  }
  return filters
}

export function createApp(store: CodexStore, privateServices?: {
  auth: AuthDependencies; admin: AdminStore; editorial: EditorialService;
  provenance?: ProvenanceService; manual?: ManualService; manualRelations?: ManualRelationService;
  evidenceAdd?: EvidenceAddService; graph?: GraphStore; ingestion?: IngestionAdminStore; references?: ReferenceService; qualification?: QualificationService; deletion?: EntityDeletionService; images?: ImageService; suggestions?: EditorialSuggestionService; publication?: PublicationBatchService
}, graph?: GraphStore, references?: ReferenceService, guides?: { admin: Router; public: Router },
  hierarchy?: EntityHierarchyService) {
  const app = express()
  app.disable('x-powered-by')

  if (privateServices) {
    app.use('/api/auth', createAuthRouter(privateServices.auth))
    if (privateServices.images) {
      app.use('/api/admin/images', requireAdmin(privateServices.auth), requireSameOrigin(privateServices.auth.config.origin), imageUploadRouter(privateServices.images))
      app.use('/api/images', imageReadRouter(privateServices.images, privateServices.auth))
    }
    if (guides) app.use('/api/admin/reading-guides', requireAdmin(privateServices.auth),
      requireSameOrigin(privateServices.auth.config.origin), express.json({ limit: '1mb' }), guides.admin)
    app.use('/api/admin', requireAdmin(privateServices.auth), requireSameOrigin(privateServices.auth.config.origin),
      express.json({ limit: '1mb' }), createAdminRouter(privateServices.admin, privateServices.editorial,
        privateServices.provenance, privateServices.manual, privateServices.manualRelations,
        privateServices.evidenceAdd, privateServices.graph, privateServices.ingestion, privateServices.references, privateServices.qualification, privateServices.deletion, privateServices.suggestions, privateServices.publication, hierarchy))
    app.use('/api/auth', (_request, response) => {
      response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found' } })
    })
    app.use('/api/admin', (_request, response) => {
      response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found' } })
    })
  }

  app.get('/api/v1/health', async (_request, response) => {
    try {
      await store.ping()
      const health: HealthResponse = {
        status: 'ok',
        service: 'hesta-codex-api',
        version: 'v1',
        database: 'ok',
      }
      response.json(health)
    } catch {
      const health: HealthResponse = {
        status: 'degraded',
        service: 'hesta-codex-api',
        version: 'v1',
        database: 'unavailable',
      }
      response.status(503).json(health)
    }
  })

  app.get('/api/v1/relation-types', async (_request, response) => {
    response.json(await store.listRelationTypes())
  })

  if (graph) app.get('/api/v1/graph', async (_request, response) => {
    response.json(await graph.publicGraph())
  })

  app.get('/api/v1/entities', async (request, response) => {
    const filters = parseEntityFilters(request.query)
    response.json(await store.listEntities(filters))
  })

  app.get('/api/v1/entities/:slug', async (request, response) => {
    const slug = request.params.slug
    if (!slug || slug.length > 200 || !slugPattern.test(slug)) {
      throw new BadRequestError('slug must be a valid lowercase URL slug')
    }

    const entity = await store.getEntityBySlug(slug)
    if (!entity) {
      response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Entity not found' } })
      return
    }
    const [wikiNavigation, entityHierarchy] = await Promise.all([
      references?.navigation(entity.id, entity.updatedAt),
      hierarchy?.read(entity.id, 'public'),
    ])
    if (entityHierarchy) response.setHeader('Cache-Control', 'no-store')
    response.json({ ...entity, ...publicWikiView(entity.bodyMarkdown, wikiNavigation),
      ...(entityHierarchy ? { hierarchy: entityHierarchy } : {}) })
  })

  if (guides) app.use('/api/v1/reading-guides', guides.public)

  app.use('/api/v1', (_request, response) => {
    response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found' } })
  })

  const handleError: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
    void _next
    if (error instanceof EditorialError) {
      response.status(error.status).json({ error: { code: error.code, message: error.message } })
      return
    }
    if (typeof error === 'object' && error !== null && 'status' in error && error.status === 413) {
      response.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Requête trop volumineuse' } })
      return
    }
    if (error instanceof SyntaxError && 'body' in error) {
      response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'JSON invalide' } })
      return
    }
    if (error instanceof BadRequestError) {
      response.status(400).json({ error: { code: 'INVALID_REQUEST', message: error.message } })
      return
    }
    console.error('Hesta Codex API request failed')
    response.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } })
  }
  app.use(handleError)

  return app
}
