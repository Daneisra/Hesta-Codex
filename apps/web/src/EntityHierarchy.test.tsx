import type { AdminEntityDetail, EntityDetail } from '@hesta-codex/shared'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { AdminEntityHierarchy } from './AdminEntityHierarchy'
import { App } from './App'

const parent = { id: 'parent-id', slug: 'racine-fictive', title: 'Racine fictive' }
const child = { id: 'child-id', slug: 'sous-fiche-fictive', title: 'Sous-fiche fictive', summary: 'Résumé fictif.' }
const stamp = '2026-01-01T00:00:00.000Z'
const base = {
  kind: 'CONCEPT' as const, placeKind: null, summary: null, bodyMarkdown: 'Contenu fictif.', aliases: [], tags: [],
  createdAt: stamp, updatedAt: stamp, publishedAt: stamp, status: 'PUBLISHED' as const, visibility: 'PUBLIC' as const,
  outgoingRelations: [], incomingRelations: [],
}

function response(data: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data } as Response
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

it('navigue de la fiche parente à la sous-fiche puis revient par le fil d’Ariane', async () => {
  const parentDetail: EntityDetail = { ...base, ...parent, hierarchy: { ancestors: [], subpages: [child] } }
  const childDetail: EntityDetail = { ...base, ...child, hierarchy: { ancestors: [parent], subpages: [] } }
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/v1/entities/' + parent.slug) return response(parentDetail)
    if (url === '/api/v1/entities/' + child.slug) return response(childDetail)
    if (url === '/api/v1/health') return response({ status: 'ok', database: 'ok' })
    return response({}, 404)
  }))
  window.history.replaceState(null, '', '/fiches/' + parent.slug)
  const user = userEvent.setup()
  render(<App />)
  const section = await screen.findByRole('region', { name: 'Sous-fiches' })
  expect(within(section).getByText(child.summary)).toBeTruthy()
  await user.click(within(section).getByRole('link', { name: /Sous-fiche fictive/ }))
  expect(window.location.pathname).toBe('/fiches/' + child.slug)
  const breadcrumb = await screen.findByRole('navigation', { name: 'Arborescence de la fiche' })
  expect(within(breadcrumb).getByText(child.title).getAttribute('aria-current')).toBe('page')
  await user.click(within(breadcrumb).getByRole('link', { name: parent.title }))
  expect(await screen.findByRole('heading', { name: parent.title })).toBeTruthy()
})

it('propose la création d’une sous-fiche depuis l’arborescence de la fiche parente', async () => {
  const detail: AdminEntityDetail = { ...base, ...parent, revisions: [], evidence: [], hierarchy: { ancestors: [], subpages: [] } }
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/auth/session') return response({ authenticated: true, isAdmin: true, user: { username: 'mj', displayName: null } })
    if (url === '/api/admin/entities/' + parent.slug) return response(detail)
    return response({}, 404)
  }))
  window.history.replaceState(null, '', '/admin/fiches/' + parent.slug)
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('link', { name: 'Créer une sous-fiche' }))
  expect(window.location.pathname).toBe('/admin/fiches/' + parent.slug + '/nouvelle-sous-fiche')
  expect(await screen.findByRole('heading', { name: 'Nouvelle sous-fiche' })).toBeTruthy()
  expect(screen.getByText(parent.title).parentElement?.textContent).toContain('Fiche parente')
  expect(screen.getByRole('link', { name: /Retour à la fiche parente/ }).getAttribute('href')).toBe('/admin/fiches/' + parent.slug)
})

it('exige un enregistrement avant de déplacer ou détacher une sous-fiche', async () => {
  const detail: AdminEntityDetail = { ...base, ...child, revisions: [], evidence: [], hierarchy: { ancestors: [parent], subpages: [] } }
  const next = { id: 'next-id', slug: 'autre-branche', title: 'Autre branche', kind: 'CONCEPT', placeKind: null, status: 'PUBLISHED', visibility: 'PUBLIC' }
  vi.stubGlobal('fetch', vi.fn(async () => response({ items: [next], limit: 20, truncated: false })))
  const user = userEvent.setup()
  const onChangeParent = vi.fn()
  render(<AdminEntityHierarchy entity={detail} disabled={false} onNavigate={vi.fn()} onAccessError={vi.fn()} onChangeParent={onChangeParent} />)
  await user.click(screen.getByText('Modifier la fiche parente'))
  await user.type(screen.getByRole('searchbox', { name: 'Rechercher une fiche du Codex' }), 'branche')
  await user.click(await screen.findByRole('button', { name: /Choisir la fiche.*Autre branche/ }))
  expect(onChangeParent).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Enregistrer le rattachement' }))
  expect(onChangeParent).toHaveBeenLastCalledWith({ parentId: next.id, expectedParentId: parent.id })
  await user.click(screen.getByRole('button', { name: 'Remettre à la racine' }))
  expect(onChangeParent).toHaveBeenCalledTimes(1)
  await user.click(screen.getByRole('button', { name: 'Enregistrer le rattachement' }))
  expect(onChangeParent).toHaveBeenLastCalledWith({ parentId: null, expectedParentId: parent.id })
})
