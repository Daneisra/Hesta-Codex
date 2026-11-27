import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import {
  readingGuideLimits as limits,
  type AdminGuideEntity,
  type AdminReadingGuide,
  type AdminReadingGuideSummary,
  type ReadingGuideInput,
  type ReadingPriority,
} from '@hesta-codex/shared'
import { errorStatus, getAdminJson, HttpError, postAdminJson } from './admin-http'
import { IngestionEntityPicker } from './IngestionEntityPicker'
import './AdminReadingGuides.css'

const endpoint = '/api/admin/reading-guides'
const initialSteps = [
  ['Comprendre Hesta', 'Les généralités, l’histoire et les repères essentiels.'],
  ['Se repérer dans le monde', 'Les continents, la carte et quelques lieux clés.'],
  ['Comprendre les pouvoirs', 'L’Empire, les institutions et les grandes organisations.'],
  ['Découvrir les peuples et croyances', 'Les peuples, les divinités et les religions.'],
  ['Préparer son aventure', 'Les lectures utiles au contexte de la campagne.'],
]

type Reading = { key: string; entity: AdminGuideEntity | null; priority: ReadingPriority; reason: string }
type Step = { key: string; title: string; introduction: string; readings: Reading[] }
type Draft = { title: string; slug: string; introduction: string; steps: Step[] }
type Selection = { mode: 'new'; template: boolean } | { mode: 'edit'; slug: string }
type AdminProps = {
  onAccessError: (status: number) => void
  onDirtyChange: (dirty: boolean) => void
  onPendingChange: (pending: boolean) => void
}

function newStep(title = '', introduction = ''): Step {
  return { key: crypto.randomUUID(), title, introduction, readings: [] }
}

function newDraft(template: boolean): Draft {
  return template ? {
    slug: 'decouvrir-hesta', title: 'Découvrir le Monde d’Hesta',
    introduction: 'Les lectures essentielles pour comprendre l’univers avant votre première aventure.',
    steps: initialSteps.map(([title, intro]) => newStep(title, intro)),
  } : { slug: '', title: '', introduction: '', steps: [] }
}

function toDraft({ slug, title, introduction, steps }: AdminReadingGuide): Draft {
  return {
    slug, title, introduction,
    steps: steps.map(step => ({
      ...step,
      key: crypto.randomUUID(),
      readings: step.readings.map(reading => ({ ...reading, key: crypto.randomUUID() })),
    })),
  }
}

function toInput({ slug, title, introduction, steps }: Draft): ReadingGuideInput {
  return {
    slug, title, introduction,
    steps: steps.map(step => ({
      title: step.title, introduction: step.introduction,
      readings: step.readings.map(({ entity, priority, reason }) => ({ entityId: entity?.id ?? null, priority, reason })),
    })),
  }
}

function move<T>(items: T[], index: number, direction: number): T[] {
  const result = [...items]
  const next = index + direction
  if (next < 0 || next >= items.length) return result
  result[index] = items[next]!
  result[next] = items[index]!
  return result
}

function OrderActions({ label, index, length, onMove, onRemove }: {
  label: string; index: number; length: number; onMove: (direction: number) => void; onRemove: () => void
}) {
  return <div className="guide-editor-actions">
    <button type="button" aria-label={'Monter ' + label} disabled={index === 0} onClick={() => onMove(-1)}>Monter</button>
    <button type="button" aria-label={'Descendre ' + label} disabled={index === length - 1} onClick={() => onMove(1)}>Descendre</button>
    <button type="button" aria-label={'Retirer ' + label} onClick={onRemove}>Retirer</button>
  </div>
}

function StepEditor({ step, index, length, used, onUpdate, onMove, onRemove, onAccessError }: {
  step: Step
  index: number
  length: number
  used: ReadonlySet<string>
  onUpdate: (patch: Partial<Step>) => void
  onMove: (direction: number) => void
  onRemove: () => void
  onAccessError: (status: number) => void
}) {
  const [pickerMessage, setPickerMessage] = useState('')
  function addReading(entity: AdminGuideEntity) {
    if (used.has(entity.id)) {
      setPickerMessage('Cette fiche figure déjà dans le parcours.')
      return
    }
    setPickerMessage('Lecture ajoutée. Renseignez la raison de la lire.')
    onUpdate({ readings: [...step.readings, { key: crypto.randomUUID(), entity, reason: '', priority: 'ESSENTIAL' }] })
  }

  return <section className="admin-section guide-editor-step">
    <div className="guide-editor-heading">
      <h2>Étape {index + 1}</h2>
      <OrderActions label={'l’étape ' + (index + 1)} index={index} length={length} onMove={onMove} onRemove={onRemove} />
    </div>
    <div className="admin-editor-grid">
      <label className="admin-editor-wide">Titre de l’étape
        <input value={step.title} required maxLength={limits.title} onChange={event => onUpdate({ title: event.target.value })} />
      </label>
      <label className="admin-editor-wide">Introduction de l’étape
        <textarea rows={2} value={step.introduction} maxLength={limits.introduction}
          onChange={event => onUpdate({ introduction: event.target.value })} />
      </label>
    </div>
    {step.readings.length > 0 && <ol className="guide-editor-readings">{step.readings.map((reading, readingIndex) => {
      const label = reading.entity?.title ?? 'la lecture supprimée ' + (readingIndex + 1)
      function updateReading(patch: Partial<Reading>) {
        onUpdate({ readings: step.readings.map(item => item.key === reading.key ? { ...item, ...patch } : item) })
      }

      return <li key={reading.key}>
        <div className="guide-editor-heading">
          <h3>{reading.entity ? <a href={'/admin/fiches/' + reading.entity.slug} target="_blank" rel="noreferrer">{label}</a> : 'Fiche supprimée'}</h3>
          <OrderActions label={label} index={readingIndex} length={step.readings.length}
            onMove={direction => onUpdate({ readings: move(step.readings, readingIndex, direction) })}
            onRemove={() => onUpdate({ readings: step.readings.filter(item => item.key !== reading.key) })} />
        </div>
        {!reading.entity && <p className="admin-warning">Fiche supprimée. Retirez cette lecture ou ajoutez une autre fiche.</p>}
        {reading.entity && !reading.entity.available && <p className="admin-warning">Fiche indisponible dans le parcours public.</p>}
        <div className="admin-editor-grid">
          <label>Importance
            <select value={reading.priority} onChange={event => updateReading({ priority: event.target.value as ReadingPriority })}>
              <option value="ESSENTIAL">Essentiel</option><option value="FURTHER">Pour approfondir</option>
            </select>
          </label>
          <label className="admin-editor-wide">Pourquoi lire cette fiche ?
            <textarea rows={2} required maxLength={limits.reason} value={reading.reason}
              onChange={event => updateReading({ reason: event.target.value })} />
          </label>
        </div>
      </li>
    })}</ol>}
    {step.readings.length < limits.readingsPerStep && <details className="guide-editor-picker">
      <summary>Ajouter une fiche</summary>
      <IngestionEntityPicker onAccessError={onAccessError} onChoose={entity => addReading({
        id: entity.id, title: entity.title, slug: entity.slug,
        available: entity.status === 'PUBLISHED' && entity.visibility === 'PUBLIC',
      })} />
      {pickerMessage && <p role="status">{pickerMessage}</p>}
    </details>}
  </section>
}

function GuideEditor({ initial, template, onBack, onAccessError, onDirtyChange, onPendingChange }: AdminProps & {
  initial?: AdminReadingGuide
  template: boolean
  onBack: () => void
}) {
  const [saved, setSaved] = useState(initial)
  const [draft, setDraft] = useState(() => initial ? toDraft(initial) : newDraft(template))
  const [baseline, setBaseline] = useState(() => toInput(draft))
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>()
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const isDirty = JSON.stringify(toInput(draft)) !== JSON.stringify(baseline)
  const used = new Set(draft.steps.flatMap(step => step.readings.flatMap(({ entity }) => entity ? [entity.id] : [])))
  const hasPublicReading = draft.steps.some(step => step.readings.some(reading => reading.entity?.available))

  useEffect(() => { onDirtyChange(isDirty) }, [isDirty, onDirtyChange])
  useEffect(() => () => onDirtyChange(false), [onDirtyChange])

  async function run(change: () => Promise<AdminReadingGuide>, message: string) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    onPendingChange(true)
    setFeedback(undefined)
    try {
      const result = await change()
      const updated = toDraft(result)
      setSaved(result)
      setDraft(updated)
      setBaseline(toInput(updated))
      setFeedback({ error: false, text: message })
    } catch (error) {
      const status = errorStatus(error)
      if (status === 401 || status === 403) onAccessError(status)
      else setFeedback({ error: true, text: error instanceof HttpError && error.code ? error.message : 'Enregistrement impossible. Réessayez.' })
    } finally {
      pending.current = false
      setBusy(false)
      onPendingChange(false)
    }
  }

  function save(event: FormEvent) {
    event.preventDefault()
    const guide = toInput(draft)
    const url = saved ? endpoint + '/' + saved.slug + '/save' : endpoint
    void run(() => postAdminJson(url, saved ? { version: saved.version, guide } : guide), 'Parcours enregistré.')
  }

  function changePublication() {
    if (!saved || isDirty) return
    const published = !saved.published
    void run(() => postAdminJson(endpoint + '/' + saved.slug + '/publication', { version: saved.version, published }),
      published ? 'Parcours publié.' : 'Parcours retiré de la publication.')
  }

  return <div className="admin-editor guide-editor">
    <button type="button" onClick={onBack} disabled={busy}>← Tous les parcours</button>
    <h1>{saved ? saved.title : 'Nouveau parcours'}</h1>
    {saved && <section className="admin-section guide-editor-publication" aria-label="Publication du parcours">
      <p><strong>{saved.published ? 'Publié' : 'Brouillon'}</strong></p>
      {saved.published && hasPublicReading && <a href={'/guide/' + saved.slug} target="_blank" rel="noreferrer">Voir le parcours public</a>}
      {!hasPublicReading && <p>Ajoutez au moins une fiche publique et publiée pour rendre ce parcours visible.</p>}
      {isDirty && <p>Enregistrez les changements avant de modifier la publication.</p>}
      <button type="button" disabled={busy || isDirty || (!saved.published && !hasPublicReading)} onClick={changePublication}>
        {saved.published ? 'Retirer le parcours de la publication' : 'Publier le parcours'}
      </button>
    </section>}
    {feedback && <p className={feedback.error ? 'admin-form-error' : 'admin-message'} role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
    <form onSubmit={save}>
      <fieldset className="guide-editor-fields" disabled={busy}>
        <section className="admin-section admin-editor-grid">
          <label>Titre du parcours
            <input required maxLength={limits.title} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} />
          </label>
          <label>Adresse du parcours
            <input required maxLength={limits.slug} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" readOnly={!!saved} value={draft.slug}
              aria-describedby="guide-slug-help" onChange={event => setDraft({ ...draft, slug: event.target.value })} />
          </label>
          <p id="guide-slug-help" className="admin-editor-wide">Minuscules, chiffres et tirets. L’adresse reste fixe après la création.</p>
          <label className="admin-editor-wide">Introduction du parcours
            <textarea rows={3} maxLength={limits.introduction} value={draft.introduction}
              onChange={event => setDraft({ ...draft, introduction: event.target.value })} />
          </label>
        </section>
        {draft.steps.map((step, index) => <StepEditor key={step.key} step={step} index={index} length={draft.steps.length} used={used}
          onAccessError={onAccessError}
          onUpdate={patch => setDraft({ ...draft, steps: draft.steps.map(item => item.key === step.key ? { ...item, ...patch } : item) })}
          onMove={direction => setDraft({ ...draft, steps: move(draft.steps, index, direction) })}
          onRemove={() => {
            if (!step.readings.length || window.confirm('Retirer cette étape et ses lectures du parcours ?')) {
              setDraft({ ...draft, steps: draft.steps.filter(item => item.key !== step.key) })
            }
          }} />)}
        <div className="guide-editor-actions">
          <button type="button" disabled={draft.steps.length >= limits.steps}
            onClick={() => setDraft({ ...draft, steps: [...draft.steps, newStep()] })}>Ajouter une étape</button>
          <button type="submit" disabled={!!saved && !isDirty}>
            {saved?.published ? 'Enregistrer sur le parcours public' : 'Enregistrer le parcours'}
          </button>
        </div>
      </fieldset>
    </form>
  </div>
}

export function AdminReadingGuides({ onNavigate, ...editorProps }: AdminProps & {
  onNavigate: (event: MouseEvent<HTMLAnchorElement>, path: string) => void
}) {
  const { onAccessError, onDirtyChange } = editorProps
  const [selection, setSelection] = useState<Selection | null>(null)
  const [guides, setGuides] = useState<AdminReadingGuideSummary[]>()
  const [selectedGuide, setSelectedGuide] = useState<AdminReadingGuide>()
  const [failed, setFailed] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const dirty = useRef(false)

  useEffect(() => {
    if (selection?.mode === 'new') return
    const controller = new AbortController()
    async function load() {
      try {
        if (selection?.mode === 'edit') {
          const guide = await getAdminJson<AdminReadingGuide>(endpoint + '/' + selection.slug, controller.signal)
          if (!controller.signal.aborted) setSelectedGuide(guide)
        } else {
          const list = await getAdminJson<AdminReadingGuideSummary[]>(endpoint, controller.signal)
          if (!controller.signal.aborted) setGuides(list)
        }
      } catch (error) {
        if (controller.signal.aborted) return
        const status = errorStatus(error)
        if (status === 401 || status === 403) onAccessError(status)
        else setFailed(true)
      }
    }
    void load()
    return () => controller.abort()
  }, [selection, refresh, onAccessError])

  function select(value: Selection | null) {
    if (dirty.current && !window.confirm('Quitter le parcours et perdre les modifications non enregistrées ?')) return
    setSelectedGuide(undefined)
    setGuides(undefined)
    setFailed(false)
    setSelection(value)
  }

  const reportDirty = useCallback((value: boolean) => {
    dirty.current = value
    onDirtyChange(value)
  }, [onDirtyChange])

  return <div className="guide-admin">
    <a className="admin-back" href="/admin" onClick={event => onNavigate(event, '/admin')}>← Tableau de bord</a>
    {selection?.mode === 'new' || selectedGuide ? <GuideEditor {...editorProps} initial={selectedGuide}
      template={selection?.mode === 'new' && selection.template} onDirtyChange={reportDirty} onBack={() => select(null)} /> : <>
      <h1>Parcours de lecture</h1>
      {failed ? <div role="alert" className="admin-message">
        Impossible de charger le parcours ou la liste.
        <button type="button" onClick={() => { setFailed(false); setRefresh(value => value + 1) }}>Réessayer</button>
        {selection && <button type="button" onClick={() => select(null)}>Tous les parcours</button>}
      </div> : !guides ? <p role="status">Chargement des parcours…</p> : <>
        <button className="admin-edit-button" type="button" onClick={() => select({ mode: 'new', template: guides.length === 0 })}>Créer un parcours</button>
        {guides.length === 0 && <p>Le premier parcours propose cinq étapes de découverte à compléter.</p>}
        {guides.length > 0 && <ul className="guide-editor-list">{guides.map(guide => <li key={guide.slug} className="admin-section">
          <h2>{guide.title}</h2>
          <p>{guide.published ? 'Publié' : 'Brouillon'}</p>
          <button className="admin-edit-button" type="button" onClick={() => select({ mode: 'edit', slug: guide.slug })}
            aria-label={'Modifier le parcours ' + guide.title}>Modifier</button>
        </li>)}</ul>}
      </>}
    </>}
  </div>
}
