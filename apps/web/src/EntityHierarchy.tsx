import type { EntityHierarchyLink, EntityHierarchy } from '@hesta-codex/shared'
import type { MouseEvent } from 'react'
import './EntityHierarchy.css'

type Navigate = (event: MouseEvent<HTMLAnchorElement>, path: string) => void

function fichePath(slug: string, admin: boolean) {
  return (admin ? '/admin/fiches/' : '/fiches/') + encodeURIComponent(slug)
}

export function EntityBreadcrumb({ ancestors, title, admin = false, onNavigate }: {
  ancestors?: EntityHierarchyLink[]
  title: string
  admin?: boolean
  onNavigate: Navigate
}) {
  if (!ancestors?.length) return null
  return <nav className="fiche-breadcrumb" aria-label="Arborescence de la fiche">
    <ol>{ancestors.map(ancestor => {
      const href = fichePath(ancestor.slug, admin)
      return <li key={ancestor.id}><a href={href} onClick={event => onNavigate(event, href)}>{ancestor.title}</a></li>
    })}
      <li><span aria-current="page">{title}</span></li>
    </ol>
  </nav>
}

export function SubpageList({ subpages, admin = false, onNavigate }: {
  subpages: EntityHierarchy['subpages']
  admin?: boolean
  onNavigate: Navigate
}) {
  if (!subpages.length) return null
  return <ul className="fiche-subpage-list">{subpages.map(fiche => {
    const href = fichePath(fiche.slug, admin)
    return <li key={fiche.id}><a href={href} onClick={event => onNavigate(event, href)}>
      <strong>{fiche.title}</strong>
      {fiche.summary && <span>{fiche.summary}</span>}
    </a></li>
  })}</ul>
}
