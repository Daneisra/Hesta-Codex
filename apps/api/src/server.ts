import { config } from 'dotenv'
import { resolve } from 'node:path'
import { createApp } from './app.js'
import { createPrismaAdminStore } from './admin/store.js'
import { createPrismaEditorialService } from './admin/editorial.js'
import { createPrismaEvidenceAddService } from './admin/evidence-add.js'
import { createPrismaManualService } from './admin/manual.js'
import { createPrismaManualRelationService } from './admin/manual-relations.js'
import { createPrismaProvenanceService } from './admin/provenance.js'
import { readAuthConfig } from './auth/config.js'
import { createDiscordOAuth } from './auth/discord.js'
import { createPrismaAuthStore } from './auth/store.js'
import { createPrismaClient } from './db.js'
import { createPrismaStore } from './store.js'
import { createPrismaGraphStore } from './graph.js'
import { createPrismaIngestionAdminStore } from './ingestion/admin.js'
import { createPrismaReferenceService } from './obsidian-references.js'
import { createPrismaQualificationService } from './reference-qualification.js'
import { createPrismaEntityDeletionService } from './admin/entity-deletion.js'
import { createPrismaImageService } from './images.js'
import { createPrismaEditorialSuggestionService } from './editorial-suggestions.js'
import { createPrismaPublicationBatchService } from './admin/publication-batch.js'
import { queueLoreAnnouncements, readDiscordLoreConfig, startDiscordLoreWorker } from './discord-lore.js'
import { createAdminReadingGuideRouter, createPublicReadingGuideRouter } from './reading-guides.js'
import { createPrismaEntityHierarchy } from './entity-hierarchy.js'

config({ path: resolve(import.meta.dirname, '../../../.env'), quiet: true })

const port = Number(process.env.PORT ?? 3000)

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535')
}

const authConfig = readAuthConfig()
const loreConfig = readDiscordLoreConfig()
const announce = loreConfig ? queueLoreAnnouncements : undefined
const prisma = createPrismaClient()
const references = createPrismaReferenceService(prisma)
const graph = createPrismaGraphStore(prisma, references)
const app = createApp(createPrismaStore(prisma), {
  auth: {
    config: authConfig,
    store: createPrismaAuthStore(prisma),
    discord: createDiscordOAuth(authConfig),
  },
  admin: createPrismaAdminStore(prisma),
  editorial: createPrismaEditorialService(prisma, announce),
  manual: createPrismaManualService(prisma),
  manualRelations: createPrismaManualRelationService(prisma),
  evidenceAdd: createPrismaEvidenceAddService(prisma),
  provenance: createPrismaProvenanceService(prisma),
  graph,
  references,
  qualification: createPrismaQualificationService(prisma),
  deletion: createPrismaEntityDeletionService(prisma, announce),
  images: createPrismaImageService(prisma),
  suggestions: createPrismaEditorialSuggestionService(prisma, announce),
  publication: createPrismaPublicationBatchService(prisma, announce),
  ingestion: createPrismaIngestionAdminStore(prisma),
}, graph, references, { admin: createAdminReadingGuideRouter(prisma), public: createPublicReadingGuideRouter(prisma) },
  createPrismaEntityHierarchy(prisma))
const server = app.listen(port, () => {
  console.log(`Hesta Codex API listening on http://localhost:${port}`)
})
const stopLoreWorker = loreConfig ? startDiscordLoreWorker(prisma, loreConfig) : undefined

let shuttingDown = false
async function shutdown() {
  if (shuttingDown) return
  shuttingDown = true
  try {
    await Promise.allSettled([stopLoreWorker?.(), new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })]).then(results => {
      const rejected = results.find(result => result.status === 'rejected')
      if (rejected) throw rejected.reason
    })
  } catch {
    console.error('Hesta Codex API shutdown failed')
    process.exitCode = 1
  } finally {
    try {
      await prisma.$disconnect()
    } catch {
      console.error('Hesta Codex database disconnect failed')
      process.exitCode = 1
    }
  }
}

process.once('SIGINT', () => void shutdown())
process.once('SIGTERM', () => void shutdown())
