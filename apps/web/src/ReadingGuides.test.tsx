import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AdminReadingGuide, EntityDetail, ReadingGuide, ReadingGuideInput } from '@hesta-codex/shared'
import { App } from './App'
import { AdminReadingGuides } from './AdminReadingGuides'

const guide: ReadingGuide = {
  slug: 'parcours-fictif', title: 'Parcours fictif', introduction: 'Une courte introduction.',
  steps: [
    { title: 'Se préparer', introduction: 'Un repère de départ.', readings: [
      { entity: { slug: 'port-fictif', title: 'Le port fictif' }, priority: 'ESSENTIAL', reason: 'Pour situer le port.' },
    ] },
    { title: 'Partir au large', introduction: 'Un repère de navigation.', readings: [
      { entity: { slug: 'archipel-fictif', title: 'L’archipel fictif' }, priority: 'FURTHER', reason: 'Pour repérer les îles.' },
    ] },
  ],
}

function response(data: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => data } as Response
}

function detail(slug: string, title: string): EntityDetail {
  return {
    id: slug, title, slug, kind: 'PLACE', placeKind: 'CITY', summary: null, tags: [], aliases: [],
    bodyMarkdown: 'Contenu fictif.', status: 'PUBLISHED', visibility: 'PUBLIC',
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    publishedAt: '2026-01-01T00:00:00.000Z', outgoingRelations: [], incomingRelations: [],
  }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

describe('parcours de lecture', () => {
  it('relie l’accueil, les étapes et les fiches avec une navigation dans les deux sens', async () => {
    window.history.replaceState(null, '', '/')
    const user = userEvent.setup()
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/api/v1/health') return response({ status: 'ok', database: 'ok' })
      if (url === '/api/v1/entities') return response([])
      if (url === '/api/v1/reading-guides') return response([{ slug: guide.slug, title: guide.title, introduction: guide.introduction }])
      if (url === '/api/v1/reading-guides/' + guide.slug) return response(guide)
      if (url === '/api/v1/entities/port-fictif') return response(detail('port-fictif', 'Le port fictif'))
      if (url === '/api/v1/entities/archipel-fictif') return response(detail('archipel-fictif', 'L’archipel fictif'))
      return response({}, 404)
    }))
    render(<App />)
    await user.click(screen.getByRole('link', { name: 'Commencer la découverte' }))
    await user.click(await screen.findByRole('link', { name: guide.title }))
    expect(await screen.findByText('Pour situer le port.')).toBeTruthy()
    expect(screen.getByText('Essentiel')).toBeTruthy()
    expect(screen.getByText('Pour approfondir')).toBeTruthy()

    await user.click(screen.getByRole('link', { name: 'Le port fictif' }))
    expect(window.location.search).toBe('?guide=parcours-fictif')
    expect(await screen.findByRole('heading', { name: 'Le port fictif' })).toBeTruthy()
    const nav = await screen.findByRole('navigation', { name: 'Navigation du parcours' })
    expect(within(nav).getByText('· Étape 1 sur 2')).toBeTruthy()
    expect(within(nav).queryByRole('link', { name: /Lecture précédente/ })).toBeNull()
    await user.click(within(nav).getByRole('link', { name: /Lecture suivante/ }))

    expect(await screen.findByRole('heading', { name: 'L’archipel fictif' })).toBeTruthy()
    expect(await screen.findByText('· Étape 2 sur 2')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Lecture précédente/ }).getAttribute('href')).toBe('/fiches/port-fictif?guide=parcours-fictif')
    await user.click(screen.getByRole('link', { name: 'Retour au parcours' }))
    expect(window.location.hash).toBe('#etape-2')
    expect(await screen.findByRole('heading', { name: 'Partir au large' })).toBeTruthy()
  })

  it('n’affiche aucun contexte si la fiche a été ouverte depuis la bibliothèque', async () => {
    window.history.replaceState(null, '', '/fiches/port-fictif')
    const fetch = vi.fn(async (url: string) => url === '/api/v1/entities/port-fictif'
      ? response(detail('port-fictif', 'Le port fictif')) : response({ status: 'ok', database: 'ok' }))
    vi.stubGlobal('fetch', fetch)
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Le port fictif' })).toBeTruthy()
    expect(screen.queryByRole('navigation', { name: 'Navigation du parcours' })).toBeNull()
    expect(fetch.mock.calls.some(([url]) => url.includes('reading-guides'))).toBe(false)
  })

  it('permet au MJ de préparer le parcours, d’ordonner les étapes et de le publier séparément', async () => {
    const user = userEvent.setup()
    let saved: AdminReadingGuide | undefined
    const entity = { id: 'entity-fictif', title: 'Le port fictif', slug: 'port-fictif', kind: 'PLACE', placeKind: 'CITY', status: 'PUBLISHED', visibility: 'PUBLIC' }
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/admin/reading-guides' && init?.method !== 'POST') return response([])
      if (url === '/api/admin/ingestion/entities/search') return response({ items: [entity], limit: 20, truncated: false })
      if (url === '/api/admin/reading-guides' && init?.method === 'POST') {
        const input = JSON.parse(String(init.body)) as ReadingGuideInput
        saved = {
          slug: input.slug, title: input.title, introduction: input.introduction, version: 1, published: false,
          steps: input.steps.map(step => ({
            ...step, readings: step.readings.map(reading => ({
              entity: { id: entity.id, slug: entity.slug, title: entity.title, available: true },
              priority: reading.priority, reason: reading.reason,
            })),
          })),
        }
        return response(saved, 201)
      }
      if (url === '/api/admin/reading-guides/decouvrir-hesta/publication') {
        return response({ ...saved, published: true, version: 2 })
      }
      return response({}, 404)
    })
    vi.stubGlobal('fetch', fetch)
    render(<AdminReadingGuides onNavigate={vi.fn()} onAccessError={vi.fn()} onDirtyChange={vi.fn()} onPendingChange={vi.fn()} />)
    await user.click(await screen.findByRole('button', { name: 'Créer un parcours' }))
    expect(screen.getAllByLabelText('Titre de l’étape')).toHaveLength(5)

    await user.click(screen.getByRole('button', { name: 'Monter l’étape 2' }))
    expect((screen.getAllByLabelText('Titre de l’étape')[0] as HTMLInputElement).value).toBe('Se repérer dans le monde')
    await user.click(screen.getAllByText('Ajouter une fiche')[0]!)
    await user.type(screen.getAllByRole('searchbox', { name: 'Rechercher une fiche du Codex' })[0]!, 'port')
    await user.click(await screen.findByRole('button', { name: 'Choisir la fiche : Le port fictif' }))
    await user.type(screen.getByLabelText('Pourquoi lire cette fiche ?'), 'Pour situer le port.')
    await user.selectOptions(screen.getByLabelText('Importance'), 'FURTHER')

    expect(screen.queryByRole('button', { name: 'Publier le parcours' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Enregistrer le parcours' }))
    const publish = await screen.findByRole('button', { name: 'Publier le parcours' })
    expect(saved?.published).toBe(false)
    expect(saved?.steps[0]?.readings[0]).toMatchObject({ reason: 'Pour situer le port.', priority: 'FURTHER' })
    await user.click(publish)
    expect(await screen.findByText('Parcours publié.')).toBeTruthy()
  })
})
