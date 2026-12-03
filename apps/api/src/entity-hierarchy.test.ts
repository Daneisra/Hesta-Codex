import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile, readdir } from 'node:fs/promises'
import type { Server } from 'node:http'
import { after, before, beforeEach, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { PrismaPg } from '@prisma/adapter-pg'
import type { AdminEntityDetail, EntityDetail } from '@hesta-codex/shared'
import { createPrismaEditorialService } from './admin/editorial.js'
import { createPrismaEntityDeletionService } from './admin/entity-deletion.js'
import { createPrismaManualService } from './admin/manual.js'
import { createPrismaAdminStore } from './admin/store.js'
import { createApp } from './app.js'
import { readAuthConfig } from './auth/config.js'
import { sessionCookieName, sessionHash } from './auth/session.js'
import { createPrismaEntityHierarchy } from './entity-hierarchy.js'
import { PrismaClient } from './prisma-client/client.ts'
import { createPrismaStore } from './store.js'

const id = (number: number) => '00000000-0000-4000-8000-' + String(number).padStart(12, '0')
const db = new PGlite()
const socket = new PGLiteSocketServer({ db, host: '127.0.0.1', port: 0, maxConnections: 1 })
const origin = 'http://localhost:5173'
const discordId = '222222222222222222'
const config = readAuthConfig({
  DISCORD_CLIENT_ID: '111111111111111111', DISCORD_CLIENT_SECRET: 'secret-fictif',
  DISCORD_REDIRECT_URI: origin + '/api/auth/discord/callback', DISCORD_ADMIN_IDS: discordId,
  SESSION_SECRET: 'fictional-session-secret-for-entity-hierarchy', SESSION_TTL_MS: '3600000',
})
const cookie = sessionCookieName(config) + '=' + 'a'.repeat(43)
let prisma: PrismaClient
let server: Server
let base: string

before(async () => {
  const migrations = new URL('../../../prisma/migrations/', import.meta.url)
  for (const name of (await readdir(migrations)).filter(name => /^\d/.test(name)).sort()) {
    await db.exec(await readFile(new URL(name + '/migration.sql', migrations), 'utf8'))
  }
  await socket.start()
  prisma = new PrismaClient({ adapter: new PrismaPg({
    host: '127.0.0.1', port: Number(socket.getServerConn().split(':')[1]), database: 'postgres', user: 'postgres', max: 1,
  }) })
  server = createApp(createPrismaStore(prisma), {
    admin: createPrismaAdminStore(prisma), editorial: createPrismaEditorialService(prisma),
    manual: createPrismaManualService(prisma),
    auth: {
      config,
      store: {
        async findSession(hash) { return hash === sessionHash('a'.repeat(43))
          ? { discordId, username: 'MJ fictif', displayName: null, expiresAt: new Date(Date.now() + 60_000) } : null },
        async rotateSession() {},
        async revokeSession() {},
      },
      discord: { authorizationUrl: () => '', async exchangeCode() { throw new Error('unused') } },
    },
  }, undefined, undefined, undefined, createPrismaEntityHierarchy(prisma)).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  base = 'http://127.0.0.1:' + address.port
})

beforeEach(async () => {
  await prisma.evidence.deleteMany()
  await prisma.revision.deleteMany()
  await prisma.entity.deleteMany()
  await prisma.source.deleteMany()
  const records = [
    { id: id(1), slug: 'racine-fictive', title: 'Racine fictive', parentId: null, visibility: 'PUBLIC', status: 'PUBLISHED' },
    { id: id(2), slug: 'branche-fictive', title: 'Branche fictive', parentId: id(1), visibility: 'PUBLIC', status: 'PUBLISHED' },
    { id: id(3), slug: 'feuille-fictive', title: 'Feuille fictive', parentId: id(2), visibility: 'PUBLIC', status: 'PUBLISHED' },
    { id: id(4), slug: 'lecture-secrete', title: 'Titre invisible', parentId: id(2), visibility: 'GM', status: 'PUBLISHED' },
    { id: id(5), slug: 'lecture-proposee', title: 'Proposition invisible', parentId: id(2), visibility: 'PUBLIC', status: 'PROPOSED' },
    { id: id(6), slug: 'autre-branche', title: 'Autre branche fictive', parentId: null, visibility: 'PUBLIC', status: 'PUBLISHED' },
  ] as const
  await prisma.entity.createMany({ data: records.map(record => ({
    ...record, kind: 'CONCEPT', bodyMarkdown: 'Texte fictif.',
    summary: record.id === id(4) ? 'Résumé invisible' : 'Résumé fictif',
    publishedAt: record.status === 'PUBLISHED' ? new Date('2026-01-01T00:00:00Z') : null,
  })) })
})

after(async () => {
  server?.closeAllConnections()
  if (server) await new Promise<void>(resolve => { server.close(() => resolve()) })
  await prisma?.$disconnect()
  await socket.stop()
  await db.close()
})

function parentRequest(slug: string, parentId: string | null, expectedParentId: string | null, opts: { cookie?: string; origin?: string } = {}) {
  return fetch(base + '/api/admin/entities/' + slug + '/parent', {
    method: 'PATCH',
    headers: { Cookie: opts.cookie ?? cookie, Origin: opts.origin ?? origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ parentId, expectedParentId }),
  })
}

async function publicFiche(slug: string) {
  const response = await fetch(base + '/api/v1/entities/' + slug)
  assert.equal(response.status, 200, await response.clone().text())
  assert.equal(response.headers.get('cache-control'), 'no-store')
  return await response.json() as EntityDetail
}

test('la consultation publique filtre les sous-fiches et interrompt le fil aux parents privés', async () => {
  const branch = await publicFiche('branche-fictive')
  assert.deepEqual(branch.hierarchy?.subpages.map(item => item.slug), ['feuille-fictive'])
  assert.doesNotMatch(JSON.stringify(branch), /lecture-secrete|Titre invisible|Résumé invisible|Proposition invisible/)
  const before = await publicFiche('feuille-fictive')
  assert.deepEqual(before.hierarchy?.ancestors.map(item => item.slug), ['racine-fictive', 'branche-fictive'])
  await prisma.entity.update({ where: { id: id(2) }, data: { visibility: 'GM' } })
  const after = await publicFiche('feuille-fictive')
  assert.deepEqual(after.hierarchy?.ancestors, [])
  assert.equal((await publicFiche('racine-fictive')).hierarchy?.subpages.length, 0)
  const admin = await fetch(base + '/api/admin/entities/branche-fictive', { headers: { Cookie: cookie } })
  assert.equal(admin.status, 200, await admin.clone().text())
  const detail = await admin.json() as AdminEntityDetail
  assert.deepEqual(new Set(detail.hierarchy?.subpages.map(item => item.slug)),
    new Set(['feuille-fictive', 'lecture-secrete', 'lecture-proposee']))
})

test('le rattachement exige un administrateur et bloque les cycles, y compris vers une descendante indirecte', async () => {
  assert.equal((await parentRequest('racine-fictive', id(6), null, { cookie: '' })).status, 401)
  assert.equal((await parentRequest('racine-fictive', id(6), null, { origin: 'https://other.example.test' })).status, 403)
  for (const parent of [id(1), id(3)]) {
    const response = await parentRequest('racine-fictive', parent, null)
    assert.equal(response.status, 409, await response.clone().text())
    assert.equal((await response.json()).error.code, 'PARENT_CYCLE')
  }
  assert.equal((await prisma.entity.findUniqueOrThrow({ where: { id: id(1) } })).parentId, null)
  assert.equal(await prisma.revision.count(), 0)
})

test('déplace puis détache une fiche existante avec révision et sans changer son adresse ni son contenu', async () => {
  const moved = await parentRequest('branche-fictive', id(6), id(1))
  assert.equal(moved.status, 200, await moved.clone().text())
  const detail = await moved.json() as AdminEntityDetail
  assert.deepEqual(detail.hierarchy?.ancestors.map(item => item.slug), ['autre-branche'])
  assert.deepEqual((await publicFiche('feuille-fictive')).hierarchy?.ancestors.map(item => item.slug), ['autre-branche', 'branche-fictive'])
  assert.equal((await parentRequest('branche-fictive', null, id(1))).status, 409)
  assert.equal((await parentRequest('branche-fictive', null, id(6))).status, 200)
  const branch = await prisma.entity.findUniqueOrThrow({ where: { id: id(2) } })
  assert.equal(branch.parentId, null)
  assert.equal(branch.slug, 'branche-fictive')
  assert.equal(branch.bodyMarkdown, 'Texte fictif.')
  assert.equal(await prisma.revision.count({ where: { entityId: branch.id } }), 2)
  assert.equal(await prisma.relation.count(), 0)
})

test('crée une sous-fiche en proposition avec sa preuve et refuse une parente introuvable', async () => {
  const payload = {
    parentId: id(2),
    entity: { title: 'Nouvelle fiche fictive', slug: 'nouvelle-fiche-fictive', kind: 'CONCEPT', visibility: 'PUBLIC' },
    source: { mode: 'new', data: { kind: 'MANUAL', label: 'Provenance fictive' } },
    evidence: { claimText: 'Énoncé fictif.' },
  }
  const create = (parentId: string) => fetch(base + '/api/admin/entities', {
    method: 'POST', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, parentId }),
  })
  const missing = await create(id(99))
  assert.equal(missing.status, 409, await missing.clone().text())
  assert.equal(await prisma.source.count(), 0)
  const response = await create(id(2))
  assert.equal(response.status, 201, await response.clone().text())
  const detail = await response.json() as AdminEntityDetail
  assert.equal(detail.status, 'PROPOSED')
  assert.equal(detail.hierarchy?.ancestors.at(-1)?.slug, 'branche-fictive')
  assert.equal(detail.evidence.length, 1)
  assert.equal(detail.revisions.length, 1)
  assert.deepEqual((await publicFiche('branche-fictive')).hierarchy?.subpages.map(item => item.slug), ['feuille-fictive'])
})

test('supprime une parente en protégeant ses sous-fiches et vérifie le bilan avant de détacher', async () => {
  const deletion = createPrismaEntityDeletionService(prisma)
  const initial = await deletion.preview('racine-fictive')
  assert.equal(initial.counts.subpages, 1)
  await prisma.entity.update({ where: { id: id(6) }, data: { parentId: id(1) } })
  await assert.rejects(deletion.remove(initial.slug, { entityId: initial.id, fingerprint: initial.fingerprint, confirm: true }),
    { code: 'ENTITY_DELETION_MODIFIED' })
  const plan = await deletion.preview('racine-fictive')
  await deletion.remove(plan.slug, { entityId: plan.id, fingerprint: plan.fingerprint, confirm: true })
  assert.equal(await prisma.entity.count(), 5)
  assert.equal((await prisma.entity.findUniqueOrThrow({ where: { id: id(2) } })).parentId, null)
  assert.deepEqual((await publicFiche('feuille-fictive')).hierarchy?.ancestors.map(item => item.slug), ['branche-fictive'])
})
