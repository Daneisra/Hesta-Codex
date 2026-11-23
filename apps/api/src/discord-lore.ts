import { z } from 'zod'
import { Prisma, type PrismaClient, EntityKind, PlaceKind } from './prisma-client/client.ts'
import { publicEntity } from './store.js'

const slugSchema = z.string().max(200).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const changeSchema = z.strictObject({
  id: z.guid(), slug: slugSchema, title: z.string(),
  kind: z.enum(EntityKind), placeKind: z.enum(PlaceKind).nullable(),
  action: z.enum(['added', 'updated', 'moved', 'withdrawn', 'deleted']),
  previousCategory: z.string().optional(),
})
export type LoreChange = z.infer<typeof changeSchema>
type Fiche = Pick<LoreChange, 'id' | 'slug' | 'title' | 'kind' | 'placeKind'> & {
  status: string; visibility: string
}
export type LoreAnnouncementWriter = (tx: Prisma.TransactionClient, changes: LoreChange[], grouped?: boolean) => Promise<void>

const kinds: Record<EntityKind, string> = {
  PERSON: 'Personnages non-joueurs', PLAYER_CHARACTER: 'Personnages joueurs', PLACE: 'Lieux',
  ORGANIZATION: 'Organisations', FAMILY: 'Familles', RELIGION: 'Religions', DEITY: 'Divinités',
  SPECIES: 'Espèces', CREATURE: 'Créatures', ARTIFACT: 'Artefacts', RUNE: 'Runes', EVENT: 'Événements',
  QUEST: 'Quêtes', SESSION: 'Sessions JDR', CONCEPT: 'Concepts', OTHER: 'Autres',
}
const places: Record<PlaceKind, string> = {
  CITY: 'Villes', CONTINENT: 'Continents', REGION: 'Régions', SEA: 'Mers', OCEAN: 'Océans', OTHER: 'Autres lieux',
}
const category = ({ kind, placeKind }: Pick<Fiche, 'kind' | 'placeKind'>) =>
  kind === 'PLACE' && placeKind ? places[placeKind] : kinds[kind]
const visible = (entity: Fiche | null): entity is Fiche =>
  entity?.status === publicEntity.status && entity.visibility === publicEntity.visibility
const hasLink = (change: LoreChange) => change.action !== 'withdrawn' && change.action !== 'deleted'

/** Capture only metadata from a public state, especially when an edit makes the fiche private. */
export function collectLoreChange(changes: LoreChange[] | undefined, before: Fiche | null, after: Fiche | null) {
  if (!changes) return
  if (!visible(after)) {
    if (visible(before)) changes.push(event(before, after ? 'withdrawn' : 'deleted'))
    return
  }
  if (!visible(before)) {
    changes.push(event(after, 'added'))
    return
  }
  if (before.kind !== after.kind || before.placeKind !== after.placeKind) {
    changes.push({ ...event(after, 'moved'), previousCategory: category(before) })
    return
  }
  changes.push(event(after, 'updated'))
}

function event({ id, slug, title, kind, placeKind }: Fiche, action: LoreChange['action']): LoreChange {
  return { id, slug, title, kind, placeKind, action }
}

const maxOriginLength = 255
const maxRoleLength = 20
export function readDiscordLoreConfig(env: NodeJS.ProcessEnv = process.env) {
  const webhook = env.DISCORD_LORE_WEBHOOK_URL?.trim()
  if (!webhook) return undefined

  const match = /^https:\/\/discord\.com\/api\/(?:v[0-9]+\/)?webhooks\/([0-9]{17,20}\/[a-zA-Z0-9_-]{20,200})\/?$/.exec(webhook)
  if (!match) throw new Error('DISCORD_LORE_WEBHOOK_URL doit être une URL de webhook Discord valide.')
  const webhookUrl = new URL('/api/webhooks/' + match[1], 'https://discord.com')
  webhookUrl.searchParams.set('wait', 'true')

  const url = URL.parse(env.DISCORD_LORE_PUBLIC_ORIGIN?.trim() ?? '')
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      url.pathname !== '/' || url.origin.length > maxOriginLength) {
    throw new Error('DISCORD_LORE_PUBLIC_ORIGIN doit être une origine HTTPS du Codex.')
  }
  const role = env.DISCORD_LORE_UPDATE_ROLE_ID?.trim() || undefined
  if (role && !/^[1-9][0-9]{16,19}$/.test(role)) throw new Error('DISCORD_LORE_UPDATE_ROLE_ID doit être un identifiant de rôle Discord.')
  return { webhookUrl, publicOrigin: url.origin, role }
}

type Config = NonNullable<ReturnType<typeof readDiscordLoreConfig>>
const actions: Record<Exclude<LoreChange['action'], 'moved'>, string> = {
  added: 'nouvelle fiche', updated: 'fiche mise à jour', withdrawn: 'fiche retirée de la bibliothèque', deleted: 'fiche supprimée',
}

function displayTitle(title: string): string {
  const clean = title.replace(/\s+/gu, ' ').replace(/[\p{Cc}\p{Cf}]/gu, '').trim()
  const characters = [...clean]
  const shortened = characters.length > 200 ? characters.slice(0, 199).join('') + '…' : clean
  return (shortened || 'Fiche sans titre').replace(/[\\*_~|[\]()<>\x60]/g, '\\$&').replaceAll('@', '@\u200b')
}

export function formatLoreAnnouncement(changes: LoreChange[], origin: string, role?: string) {
  const groups = new Map<string, string[]>()
  for (const change of changes) {
    const heading = category(change)
    const title = displayTitle(change.title)
    const name = hasLink(change) ? '[' + title + '](' + origin + '/fiches/' + change.slug + ')' : title
    const action = change.action === 'moved' ? 'déplacée de ' + change.previousCategory + ' vers ' + heading : actions[change.action]
    const lines = groups.get(heading) ?? []
    lines.push('• ' + name + ' — ' + action)
    groups.set(heading, lines)
  }
  const sections = [...groups].map(([heading, lines]) => '**' + heading + '**\n' + lines.join('\n'))
  return {
    content: ['**Mise à jour du lore**', ...sections, ...(role ? ['<@&' + role + '>'] : [])].join('\n\n'),
    flags: 4, // Suppress link previews.
    allowed_mentions: { parse: [], roles: role ? [role] : [] },
  }
}

function splitAnnouncements(changes: LoreChange[]) {
  // Reserve room for the longest permitted origin and role after reconfiguration.
  const pages: LoreChange[][] = []
  let page: LoreChange[] = []
  for (const change of changes) {
    const length = formatLoreAnnouncement([...page, change], 'x'.repeat(maxOriginLength), '1'.repeat(maxRoleLength)).content.length
    if (page.length && length > 2000) {
      pages.push(page)
      page = []
    }
    page.push(change)
  }
  if (page.length) pages.push(page)
  return pages
}

export const queueLoreAnnouncements: LoreAnnouncementWriter = async (tx, changes, grouped = false) => {
  if (!changes.length) return
  const valid = changes.filter(change => slugSchema.safeParse(change.slug).success)
  if (!valid.length) return
  // Keep category sections together across pages of a large operation.
  valid.sort((a, b) => category(a).localeCompare(category(b), 'fr') || a.title.localeCompare(b.title, 'fr'))
  await tx.discordLoreAnnouncement.createMany({
    data: splitAnnouncements(valid).map((page, index) => ({ changes: page, pingRole: grouped && index === 0 })),
  })
}

const idleDelay = 2_000
const leaseMilliseconds = 60_000
const maxAttempts = 12
const maxTimerDelay = 2_147_483_647
const changesSchema = z.array(changeSchema)

export async function deliverNextLoreAnnouncement(prisma: PrismaClient, config: Config, send: typeof fetch = fetch): Promise<number | null> {
  const now = new Date()
  const [job] = await prisma.$queryRaw<Array<{ id: bigint; changes: unknown; pingRole: boolean; attempts: number }>>(Prisma.sql`
    UPDATE "DiscordLoreAnnouncement"
    SET "availableAt" = ${new Date(now.getTime() + leaseMilliseconds)}, "attempts" = "attempts" + 1
    WHERE id = (
      SELECT id FROM "DiscordLoreAnnouncement"
      WHERE "failedAt" IS NULL AND "availableAt" <= ${now}
      ORDER BY "availableAt", id
      LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    RETURNING id, changes, "pingRole", attempts
  `)
  if (!job) return idleDelay

  const where = { id: job.id, attempts: job.attempts }
  const parsed = changesSchema.safeParse(job.changes)
  if (!parsed.success) {
    await prisma.discordLoreAnnouncement.updateMany({ where, data: { failedAt: now } })
    console.error('Annonce Discord du lore invalide (file #' + job.id + ').')
    return idleDelay
  }
  const linked = parsed.data.filter(hasLink)
  const current = linked.length ? await prisma.entity.findMany({
    where: { ...publicEntity, id: { in: linked.map(change => change.id) } },
    select: { id: true, slug: true },
  }) : []
  const publicSlugs = new Map(current.map(entity => [entity.id, entity.slug]))
  const changes = parsed.data.filter(change => !hasLink(change) || publicSlugs.get(change.id) === change.slug)
  if (!changes.length) {
    await prisma.discordLoreAnnouncement.deleteMany({ where })
    return idleDelay
  }

  const payload = formatLoreAnnouncement(changes, config.publicOrigin, job.pingRole ? config.role : undefined)
  let status: number | undefined
  let retryAfter = 0
  let cooldown = idleDelay
  try {
    const response = await send(config.webhookUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), redirect: 'error', signal: AbortSignal.timeout(8_000),
    })
    status = response.status
    if (status === 429) {
      const header = response.headers.get('Retry-After')
      const body: unknown = header === null ? await response.json().catch(() => null) : null
      const delay = header ?? (body && typeof body === 'object' && 'retry_after' in body ? body.retry_after : null)
      const seconds = typeof delay === 'number' || typeof delay === 'string' ? Number(delay) : NaN
      retryAfter = Number.isFinite(seconds) && seconds > 0 ? Math.min(maxTimerDelay, Math.ceil(seconds * 1000)) : 30_000
    }
    if (response.headers.get('X-RateLimit-Remaining') === '0') {
      const seconds = Number(response.headers.get('X-RateLimit-Reset-After'))
      if (Number.isFinite(seconds)) cooldown = Math.max(cooldown, Math.ceil(seconds * 1000))
    }
    if (!response.bodyUsed) await response.body?.cancel()
  } catch { /* Responses and transport errors may contain webhook credentials. */ }

  if (status !== undefined && status >= 200 && status < 300) {
    await prisma.discordLoreAnnouncement.deleteMany({ where })
    return cooldown
  }
  const permanentWebhookError = status === 401 || status === 403 || status === 404
  const retryable = status === undefined || status === 408 || status === 429 || status >= 500
  const delay = Math.max(retryAfter, Math.min(3_600_000, 5_000 * 2 ** Math.min(job.attempts - 1, 10)))
  const failed = !permanentWebhookError && (!retryable || (status !== 429 && job.attempts >= maxAttempts))
  await prisma.discordLoreAnnouncement.updateMany({
    where, data: failed ? { failedAt: new Date() } : {
      availableAt: new Date(Date.now() + delay),
      ...(status === 429 || permanentWebhookError ? { attempts: { decrement: 1 } } : {}),
    },
  })
  console.error('Envoi de l’annonce Discord #' + job.id + ' en échec (' + (status ?? 'réseau') + ').')
  if (permanentWebhookError) {
    console.error('Envoi Discord suspendu. Vérifiez le webhook puis redémarrez l’API.')
    return null
  }
  return Math.max(cooldown, retryAfter)
}

export function startDiscordLoreWorker(prisma: PrismaClient, config: Config) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let running: Promise<void> | undefined
  let stopped = false
  function schedule(delay: number) {
    if (stopped) return
    timer = setTimeout(() => {
      running = deliverNextLoreAnnouncement(prisma, config).catch(() => {
        console.error('File d’annonces Discord momentanément indisponible.')
        return idleDelay
      }).then(next => {
        if (next !== null) schedule(next)
      })
    }, Math.min(delay, maxTimerDelay))
    timer.unref()
  }
  schedule(0)
  return async () => {
    stopped = true
    clearTimeout(timer)
    await running
  }
}
