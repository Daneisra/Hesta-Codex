import { useState, type MouseEvent } from 'react'
import type { AdminEntityDetail, AdminParentChange, EntityHierarchyLink } from '@hesta-codex/shared'
import { IngestionEntityPicker } from './IngestionEntityPicker'
import { SubpageList } from './EntityHierarchy'

export function AdminEntityHierarchy({ entity, disabled, onNavigate, onChangeParent, onAccessError }: {
  entity: AdminEntityDetail
  disabled: boolean
  onNavigate: (event: MouseEvent<HTMLAnchorElement>, path: string) => void
  onChangeParent: (input: AdminParentChange) => void
  onAccessError: (status: number) => void
}) {
  const parent = entity.hierarchy?.ancestors.at(-1) ?? null
  const [candidate, setCandidate] = useState<EntityHierarchyLink | null | undefined>(undefined)
  const [message, setMessage] = useState('')
  const editAllowed = !disabled && entity.status !== 'ARCHIVED'
  const createHref = '/admin/fiches/' + encodeURIComponent(entity.slug) + '/nouvelle-sous-fiche'
  const subpages = entity.hierarchy?.subpages ?? []
  const changed = candidate !== undefined && (candidate?.id ?? null) !== (parent?.id ?? null)

  return <section className="admin-section fiche-hierarchy" aria-label="Arborescence">
    <div className="fiche-hierarchy-heading">
      <h2>Sous-fiches</h2>
      {entity.status !== 'ARCHIVED' && !disabled && <a className="admin-edit-button fiche-create-subpage" href={createHref}
        onClick={event => onNavigate(event, createHref)}>Créer une sous-fiche</a>}
    </div>
    {subpages.length ? <SubpageList subpages={subpages} admin onNavigate={onNavigate} />
      : <p className="admin-muted">Aucune sous-fiche.</p>}
    {entity.status !== 'ARCHIVED' && <details className="fiche-parent-editor admin-editor">
      <summary>Modifier la fiche parente</summary>
      <p>{parent ? <>Fiche parente actuelle <strong>{parent.title}</strong></> : 'Cette fiche est à la racine.'}</p>
      <fieldset disabled={!editAllowed}>
        <IngestionEntityPicker onAccessError={onAccessError} onChoose={fiche => {
          if (fiche.id === entity.id) {
            setCandidate(undefined)
            setMessage('Une fiche ne peut pas être sa propre parente.')
            return
          }
          setMessage('')
          setCandidate(fiche)
        }} />
        {parent && <button type="button" onClick={() => { setMessage(''); setCandidate(null) }}>Remettre à la racine</button>}
        {message && <p role="status">{message}</p>}
        {changed && <div className="fiche-parent-confirmation">
          <p>{candidate ? <>Rattacher à <strong>{candidate.title}</strong> (/{candidate.slug}).</>
            : 'Remettre cette fiche à la racine.'}</p>
          <div className="fiche-parent-actions">
            <button type="button" onClick={() => { setCandidate(undefined); setMessage('') }}>Annuler le choix</button>
            <button type="button" onClick={() => onChangeParent({ parentId: candidate?.id ?? null, expectedParentId: parent?.id ?? null })}>
              Enregistrer le rattachement
            </button>
          </div>
        </div>}
      </fieldset>
    </details>}
  </section>
}
