import { useEffect, useState, type MouseEvent } from 'react'
import type { ReadingGuide, ReadingGuideSummary } from '@hesta-codex/shared'
import { scrollToWikiAnchor } from './WikiMarkdown'

type Navigate = (event: MouseEvent<HTMLAnchorElement>, href: string) => void
const endpoint = '/api/v1/reading-guides'

type GuideLoad<T> =
  | { phase: 'loading' }
  | { phase: 'missing' | 'error' }
  | { phase: 'ready'; value: T }

function useGuide<T>(url: string) {
  const [state, setState] = useState<GuideLoad<T>>({ phase: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(url, { signal: controller.signal, cache: 'no-store', headers: { Accept: 'application/json' } })
        const value = response.ok ? await response.json() as T : undefined
        if (controller.signal.aborted) return
        if (value !== undefined) setState({ phase: 'ready', value })
        else setState({ phase: response.status === 404 ? 'missing' : 'error' })
      } catch {
        if (!controller.signal.aborted) setState({ phase: 'error' })
      }
    }
    void load()
    return () => controller.abort()
  }, [url, attempt])

  return {
    state,
    retry() { setState({ phase: 'loading' }); setAttempt(value => value + 1) },
  }
}

function GuideFeedback({ phase, retry }: { phase: 'loading' | 'missing' | 'error'; retry: () => void }) {
  if (phase === 'loading') return <p role="status">Chargement du guide…</p>
  if (phase === 'missing') return <p>Ce parcours n’est pas disponible pour le moment.</p>
  return <div role="alert"><p>Le guide est momentanément indisponible.</p><button type="button" onClick={retry}>Réessayer</button></div>
}

export function ReadingGuideIndex({ onNavigate }: { onNavigate: Navigate }) {
  const { state, retry } = useGuide<ReadingGuideSummary[]>(endpoint)
  return <section className="reading-guide">
    <h1>Guide de découverte d’Hesta</h1>
    {state.phase !== 'ready' ? <GuideFeedback phase={state.phase} retry={retry} /> : state.value.length ? (
      <ul className="reading-guide-index">{state.value.map(guide => {
        const href = '/guide/' + guide.slug
        return <li key={guide.slug}>
          <h2><a href={href} onClick={event => onNavigate(event, href)}>{guide.title}</a></h2>
          {guide.introduction && <p>{guide.introduction}</p>}
        </li>
      })}</ul>
    ) : <p>Aucun parcours de lecture n’est disponible pour le moment. <a href="/" onClick={event => onNavigate(event, '/')}>Explorer la bibliothèque</a></p>}
  </section>
}

function readingHref(guide: string, fiche: string) {
  return '/fiches/' + fiche + '?guide=' + guide
}

export function ReadingGuidePage({ slug, onNavigate }: { slug: string; onNavigate: Navigate }) {
  const { state, retry } = useGuide<ReadingGuide>(endpoint + '/' + slug)
  useEffect(() => {
    if (state.phase === 'ready') scrollToWikiAnchor()
  }, [state])

  return <section className="reading-guide">
    <a className="back-link" href="/guide" onClick={event => onNavigate(event, '/guide')}>← Tous les parcours</a>
    {state.phase !== 'ready' ? <>
      <h1>Guide de découverte d’Hesta</h1><GuideFeedback phase={state.phase} retry={retry} />
    </> : <>
      <h1>{state.value.title}</h1>
      {state.value.introduction && <p className="reading-guide-intro">{state.value.introduction}</p>}
      <ol className="reading-guide-steps">{state.value.steps.map((step, index) => (
        <li key={index} className="reading-guide-step">
          <div className="reading-guide-number" aria-hidden="true">{index + 1}</div>
          <section aria-labelledby={'etape-' + (index + 1)}>
            <h2 id={'etape-' + (index + 1)} tabIndex={-1}>{step.title}</h2>
            {step.introduction && <p>{step.introduction}</p>}
            <ol className="reading-guide-readings">{step.readings.map(reading => {
              const href = readingHref(slug, reading.entity.slug)
              return <li key={reading.entity.slug}>
                <div className="reading-guide-reading-heading">
                  <a href={href} onClick={event => onNavigate(event, href)}>{reading.entity.title}</a>
                  <span className={reading.priority === 'ESSENTIAL' ? 'reading-guide-essential' : ''}>
                    {reading.priority === 'ESSENTIAL' ? 'Essentiel' : 'Pour approfondir'}
                  </span>
                </div>
                <p>{reading.reason}</p>
              </li>
            })}</ol>
          </section>
        </li>
      ))}</ol>
    </>}
  </section>
}

export function ReadingGuideNavigation({ guideSlug, entitySlug, onNavigate }: { guideSlug: string; entitySlug: string; onNavigate: Navigate }) {
  const { state } = useGuide<ReadingGuide>(endpoint + '/' + guideSlug)
  if (state.phase !== 'ready') return null
  const { title, steps } = state.value
  const readings = steps.flatMap((step, index) => step.readings.map(({ entity }) => ({ ...entity, step: index + 1 })))
  const index = readings.findIndex(reading => reading.slug === entitySlug)
  if (index < 0) return null
  const previous = readings[index - 1], next = readings[index + 1]
  const step = readings[index]!.step
  const guideHref = '/guide/' + guideSlug + '#etape-' + step

  return <nav className="reading-guide-navigation" aria-label="Navigation du parcours">
    <p><strong>{title}</strong> <span>· Étape {step} sur {steps.length}</span></p>
    <div>
      {previous && <a href={readingHref(guideSlug, previous.slug)} aria-label={'Lecture précédente – ' + previous.title}
        onClick={event => onNavigate(event, readingHref(guideSlug, previous.slug))}>← Lecture précédente</a>}
      <a href={guideHref} onClick={event => onNavigate(event, guideHref)}>Retour au parcours</a>
      {next && <a href={readingHref(guideSlug, next.slug)} aria-label={'Lecture suivante – ' + next.title}
        onClick={event => onNavigate(event, readingHref(guideSlug, next.slug))}>Lecture suivante →</a>}
    </div>
  </nav>
}
