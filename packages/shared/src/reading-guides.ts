export type ReadingPriority = 'ESSENTIAL' | 'FURTHER'

export interface ReadingGuideSummary {
  slug: string
  title: string
  introduction: string
}

export interface GuideEntity {
  id: string
  slug: string
  title: string
}

export interface ReadingGuide extends ReadingGuideSummary {
  steps: Array<{
    title: string
    introduction: string
    readings: Array<{
      entity: Pick<GuideEntity, 'slug' | 'title'>
      priority: ReadingPriority
      reason: string
    }>
  }>
}

export interface AdminGuideEntity extends GuideEntity {
  available: boolean
}

export interface AdminReadingGuideSummary extends ReadingGuideSummary {
  published: boolean
}

export interface AdminReadingGuide extends AdminReadingGuideSummary {
  version: number
  steps: Array<{
    title: string
    introduction: string
    readings: Array<{
      entity: AdminGuideEntity | null
      priority: ReadingPriority
      reason: string
    }>
  }>
}

export interface ReadingGuideInput extends ReadingGuideSummary {
  steps: Array<{
    title: string
    introduction: string
    readings: Array<{
      entityId: string | null
      priority: ReadingPriority
      reason: string
    }>
  }>
}

export const readingGuideLimits = {
  slug: 100,
  title: 160,
  introduction: 1200,
  reason: 500,
  steps: 15,
  readingsPerStep: 20,
} as const
