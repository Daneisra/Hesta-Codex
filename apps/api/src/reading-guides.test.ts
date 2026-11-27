import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readdir, readFile } from 'node:fs/promises'
import type { Server } from 'node:http'
import { after, before, beforeEach, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { PrismaPg } from '@prisma/adapter-pg'
import type { AdminReadingGuide, ReadingGuide, ReadingGuideInput } from '@hesta-codex/shared'
import { createPrismaEditorialService } from './admin/editorial.js'
import { createPrismaAdminStore } from './admin/store.js'
import { createApp } from './app.js'
import { readAuthConfig } from './auth/config.js'
import { sessionCookieName, sessionHash } from './auth/session.js'
import { PrismaClient } from './prisma-client/client.ts'
import { createAdminReadingGuideRouter, createPublicReadingGuideRouter } from './reading-guides.js'
import { createPrismaStore } from './store.js'

const db = new PGlite()
const socket = new PGLiteSocketServer({ db, host: '127.0.0.1', port: 0, maxConnections: 1 })
const origin = 'http://localhost:5173'
const adminId = '222222222222222222'
const authConfig = readAuthConfig({
  DISCORD_CLIENT_ID: '111111111111111111', DISCORD_CLIENT_SECRET: 'secret-fictif',
  DISCORD_REDIRECT_URI: origin + '/api/auth/discord/callback', DISCORD_ADMIN_IDS: adminId,
  SESSION_SECRET: 'fictional-session-secret-for-reading-guides', SESSION_TTL_MS: '3600000',
})
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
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
    admin: createPrismaAdminStore(prisma),
    editorial: createPrismaEditorialService(prisma),
    auth: {
      config: authConfig,
      store: {
        async findSession(hash) {
          const discordId = hash === sessionHash('a'.repeat(43)) ? adminId
            : hash === sessionHash('b'.repeat(43)) ? '333333333333333333' : null
          return discordId ? { discordId, username: 'MJ fictif', displayName: null, expiresAt: new Date(Date.now() + 60000) } : null
        },
        async rotateSession() {},
        async revokeSession() {},
      },
      discord: { authorizationUrl: () => '', async exchangeCode() { throw new Error('unused') } },
    },
  }, undefined, undefined, {
    admin: createAdminReadingGuideRouter(prisma),
    public: createPublicReadingGuideRouter(prisma),
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  base = 'http://127.0.0.1:' + address.port
})

beforeEach(async () => {
  await prisma.readingGuide.deleteMany()
  await prisma.entity.deleteMany()
  const entities = [
    { id: id(1), title: 'Le port fictif', slug: 'port-fictif', status: 'PUBLISHED', visibility: 'PUBLIC' },
    { id: id(2), title: 'Le refuge privé', slug: 'refuge-prive', status: 'PUBLISHED', visibility: 'GM' },
    { id: id(3), title: 'La vallée fictive', slug: 'vallee-fictive', status: 'PUBLISHED', visibility: 'PUBLIC' },
    { id: id(4), title: 'Le fort en brouillon', slug: 'fort-brouillon', status: 'PROPOSED', visibility: 'PUBLIC' },
  ] as const
  await prisma.entity.createMany({ data: entities.map(item => ({
    ...item, kind: 'PLACE', placeKind: 'CITY', bodyMarkdown: 'Contenu original fictif', aliases: ['Alias fictif'],
    publishedAt: item.status === 'PUBLISHED' ? new Date('2026-01-01T00:00:00Z') : null,
  })) })
})

after(async () => {
  server?.closeAllConnections()
  if (server) await new Promise<void>(resolve => { server.close(() => resolve()) })
  await prisma?.$disconnect()
  await socket.stop()
  await db.close()
})

const admin = (path = '', body?: unknown, token: string | null = 'a', requestOrigin = origin) => fetch(base + '/api/admin/reading-guides' + path, {
  method: body === undefined ? 'GET' : 'POST',
  headers: { ...(token ? { Cookie: sessionCookieName(authConfig) + '=' + token.repeat(43) } : {}),
    Origin: requestOrigin, 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
})
const readPublic = (path = '') => fetch(base + '/api/v1/reading-guides' + path)

function draft(): ReadingGuideInput {
  return {
    slug: 'parcours-fictif', title: 'Parcours fictif', introduction: 'Des repères pour la lecture.',
    steps: [
      { title: 'Étape privée', introduction: 'Introduction privée.', readings: [
        { entityId: id(2), priority: 'ESSENTIAL', reason: 'Raison réservée aux MJ.' },
        { entityId: id(4), priority: 'ESSENTIAL', reason: 'Brouillon à garder privé.' },
      ] },
      { title: 'Étape publique', introduction: 'En route.', readings: [
        { entityId: id(3), priority: 'FURTHER', reason: 'Pour découvrir la vallée.' },
        { entityId: id(1), priority: 'ESSENTIAL', reason: 'Pour repérer le port.' },
      ] },
    ],
  }
}

async function create(input = draft()) {
  const response = await admin('', input)
  assert.equal(response.status, 201, await response.clone().text())
  return await response.json() as AdminReadingGuide
}

test('les routes MJ exigent une session administrateur et une origine valide pour écrire', async () => {
  assert.equal((await admin('', undefined, null)).status, 401)
  assert.equal((await admin('', undefined, 'b')).status, 403)
  assert.equal((await admin('', draft(), 'a', 'https://other.example.test')).status, 403)
  assert.equal(await prisma.readingGuide.count(), 0)
})

test('publie le parcours dans l’ordre prévu en masquant toutes les données indisponibles', async () => {
  const guide = await create()
  assert.equal(guide.published, false)
  assert.equal(guide.steps[0]!.readings[0]!.entity?.available, false)
  assert.deepEqual(await (await readPublic()).json(), [])
  assert.equal((await readPublic('/' + guide.slug)).status, 404)

  const response = await admin('/' + guide.slug + '/publication', { version: guide.version, published: true })
  assert.equal(response.status, 200)
  assert.equal((await (await readPublic()).json()).length, 1)
  const detail = await readPublic('/' + guide.slug)
  assert.equal(detail.headers.get('cache-control'), 'no-store')
  const body = await detail.text()
  assert.doesNotMatch(body, /privation|refuge|fort en brouillon|Raison réservée|Introduction privée|status|visibility|version|entityId|bodyMarkdown/i)
  const publicGuide = JSON.parse(body) as ReadingGuide
  assert.deepEqual(publicGuide.steps.map(step => step.title), ['Étape publique'])
  assert.deepEqual(publicGuide.steps[0]!.readings, [
    { entity: { slug: 'vallee-fictive', title: 'La vallée fictive' }, priority: 'FURTHER', reason: 'Pour découvrir la vallée.' },
    { entity: { slug: 'port-fictif', title: 'Le port fictif' }, priority: 'ESSENTIAL', reason: 'Pour repérer le port.' },
  ])
  const entity = await prisma.entity.findUniqueOrThrow({ where: { id: id(2) } })
  assert.equal(entity.visibility, 'GM')
  assert.equal(entity.bodyMarkdown, 'Contenu original fictif')
})

test('une fiche supprimée est signalée côté MJ et une fiche retirée disparaît immédiatement', async () => {
  const guide = await create()
  const published = await admin('/' + guide.slug + '/publication', { version: guide.version, published: true })
  assert.equal(published.status, 200)
  await prisma.entity.delete({ where: { id: id(1) } })
  const adminResult = await (await admin('/' + guide.slug)).json() as AdminReadingGuide
  assert.equal(adminResult.steps[1]!.readings[1]!.entity, null)
  const publicResult = await (await readPublic('/' + guide.slug)).json() as ReadingGuide
  assert.deepEqual(publicResult.steps[0]!.readings.map(reading => reading.entity.slug), ['vallee-fictive'])

  await prisma.entity.update({ where: { id: id(3) }, data: { visibility: 'GM' } })
  assert.deepEqual(await (await readPublic()).json(), [])
  assert.equal((await readPublic('/' + guide.slug)).status, 404)
  assert.equal((await admin('/' + guide.slug + '/publication', { version: adminResult.version, published: false })).status, 200)
})

test('le réordonnancement et la publication utilisent une version et la sauvegarde est atomique', async () => {
  const input = draft()
  const guide = await create(input)
  const path = '/' + guide.slug + '/save'
  const reordered = { ...input, steps: [...input.steps].reverse() }
  reordered.steps[0]!.readings = [...reordered.steps[0]!.readings].reverse()
  const saved = await admin(path, { version: guide.version, guide: reordered })
  assert.equal(saved.status, 200)
  const updated = await saved.json() as AdminReadingGuide
  assert.equal(updated.steps[0]!.readings[0]!.entity?.slug, 'port-fictif')
  assert.equal(updated.version, guide.version + 1)
  assert.equal((await admin(path, { version: guide.version, guide: input })).status, 409)
  assert.equal((await admin('/' + guide.slug + '/publication', { version: guide.version, published: true })).status, 409)

  const invalid = draft()
  invalid.steps[0]!.readings[0]!.entityId = id(100)
  const failed = await admin(path, { version: updated.version, guide: invalid })
  assert.equal(failed.status, 409, await failed.clone().text())
  assert.deepEqual(await (await admin('/' + guide.slug)).json(), updated)
})

test('refuse les doublons dans un parcours, mais une fiche peut figurer dans plusieurs parcours', async () => {
  const first = draft()
  const guide = await create(first)
  assert.equal((await admin('', first)).status, 409)
  await create({ ...first, slug: 'second-parcours' })
  const duplicate = draft()
  duplicate.steps[0]!.readings[0]!.entityId = id(1)
  assert.equal((await admin('/' + guide.slug + '/save', { version: guide.version, guide: duplicate })).status, 400)
  const privateOnly = await create({ ...first, slug: 'parcours-indisponible', steps: [first.steps[0]!] })
  assert.equal((await admin('/parcours-indisponible/publication', { version: privateOnly.version, published: true })).status, 409)
  assert.equal((await readPublic('/parcours-indisponible')).status, 404)
})
