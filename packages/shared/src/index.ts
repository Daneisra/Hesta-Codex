export interface HealthResponse {
  status: 'ok' | 'degraded'
  service: 'hesta-codex-api'
  version: 'v1'
  database: 'ok' | 'unavailable'
}

export interface RelationTypeItem {
  id: string
  code: string
  label: string
  inverseCode: string | null
  inverseLabel: string | null
  symmetric: boolean
}

export * from './reading-guides.js'

export interface AdminEntityDeletionPlan {
  id: string; slug: string; title: string; status: EditorialStatus; fingerprint: string
  counts: { relations: number; directEvidence: number; relationEvidence: number; revisions: number
    associationDecisions: number; associations: number; referenceIgnores: number; images: number; subpages?: number }
}
export interface AdminEntityDeletionRequest { entityId: string; fingerprint: string; confirm: true }

export type EntityKind =
  | 'PERSON'
  | 'PLAYER_CHARACTER'
  | 'PLACE'
  | 'ORGANIZATION'
  | 'FAMILY'
  | 'RELIGION'
  | 'DEITY'
  | 'SPECIES'
  | 'CREATURE'
  | 'ARTIFACT'
  | 'RUNE'
  | 'EVENT'
  | 'QUEST'
  | 'SESSION'
  | 'CONCEPT'
  | 'OTHER'

export type PlaceKind = 'CITY' | 'CONTINENT' | 'REGION' | 'SEA' | 'OCEAN' | 'OTHER'

export const entityKindName = (kind: EntityKind) => kind === 'PLAYER_CHARACTER' ? 'PLAYER_CHARACTER (PJ)' : kind === 'PERSON' ? 'PERSON (PNJ)' : kind

/** Projection de lecture minimale ; les identifiants restent ceux du Codex. */
export interface GraphNode {
  id: string
  slug: string
  title: string
  kind: EntityKind
  placeKind: PlaceKind | null
  summary: string | null
  aliases: string[]
}

export interface GraphEdge {
  origin?: 'OBSIDIAN'
  occurrences?: number
  id: string
  source: string
  target: string
  type: string
  label: string
  inverseLabel: string | null
  symmetric: boolean
}

export interface GraphResponse { nodes: GraphNode[]; edges: GraphEdge[] }
export interface AdminGraphNode extends GraphNode { status: EditorialStatus; visibility: Visibility }
export interface AdminGraphEdge extends GraphEdge { status: EditorialStatus; visibility: Visibility }
export interface ObsidianGraphEdge extends GraphEdge { origin: 'OBSIDIAN'; status?: never; visibility?: never }
export interface AdminGraphResponse {
  nodes: AdminGraphNode[]; edges: (AdminGraphEdge | ObsidianGraphEdge)[]
  obsidianStats?: import('./obsidian.js').ReferenceStats
}

export interface EntityListItem {
  id: string
  slug: string
  kind: EntityKind
  placeKind: PlaceKind | null
  title: string
  summary: string | null
  tags: string[]
}

export interface EntityRelationItem {
  id: string
  description: string | null
  relationType: RelationTypeItem
  entity: EntityListItem
}

export interface EntityHierarchyLink {
  id: string
  slug: string
  title: string
}

export interface EntityHierarchy {
  ancestors: EntityHierarchyLink[]
  subpages: Array<EntityHierarchyLink & { summary: string | null }>
}

export interface AdminParentChange {
  parentId: string | null
  expectedParentId: string | null
}

export interface EntityDetail extends EntityListItem {
  hierarchy?: EntityHierarchy
  wikiNavigation?: import('./obsidian.js').WikiNavigation
  bodyMarkdown: string
  aliases: string[]
  status: 'PUBLISHED'
  visibility: 'PUBLIC'
  createdAt: string
  updatedAt: string
  publishedAt: string
  outgoingRelations: EntityRelationItem[]
  incomingRelations: EntityRelationItem[]
}

export type EditorialStatus = 'DRAFT' | 'PROPOSED' | 'PUBLISHED' | 'ARCHIVED'
export type Visibility = 'PUBLIC' | 'PLAYERS' | 'GM' | 'SECRET'
export type SourceKind = 'MANUAL' | 'OBSIDIAN' | 'DISCORD' | 'HESTA_MAP' | 'YOUTUBE' | 'AI_DERIVED' | 'OTHER'

export type AuthSessionResponse =
  | { authenticated: false; isAdmin: false; user: null }
  | { authenticated: true; isAdmin: boolean; user: { username: string; displayName: string | null } }

export interface AdminEntityListItem extends EntityListItem {
  status: EditorialStatus
  visibility: Visibility
  updatedAt: string
}

export interface AdminEntityListResponse {
  items: AdminEntityListItem[]
  total: number
  page: number
  pageSize: number
}

export interface AdminSource {
  id: string
  kind: SourceKind
  label: string
  externalId: string | null
  url: string | null
  authorLabel: string | null
  publishedAt: string | null
  visibility: Visibility
  updatedAt: string
}

export interface AdminSourceListResponse {
  items: AdminSource[]
  total: number
  page: number
  pageSize: number
}

export interface AdminManualCreateRequest {
  parentId?: string
  entity: {
    slug: string
    kind: EntityKind
    placeKind: PlaceKind | null
    title: string
    summary: string | null
    bodyMarkdown: string
    aliases: string[]
    tags: string[]
    visibility: Visibility
  }
  source: { mode: 'existing'; sourceId: string } | {
    mode: 'new'
    data: {
      kind: SourceKind
      label: string
      externalId: string | null
      url: string | null
      authorLabel: string | null
      publishedAt: string | null
      visibility: Visibility
    }
  }
  evidence: {
    claimText: string
    sourceExcerpt: string | null
    locator: string | null
    timeStartSeconds: number | null
    timeEndSeconds: number | null
    confidence: number | null
    visibility: Visibility
  }
}

export interface AdminManualRelationRequest {
  fromEntityId: string
  toEntityId: string
  relationCode: string
  description?: string | null
  visibility?: Visibility
  source: AdminManualCreateRequest['source']
  evidence: AdminManualCreateRequest['evidence']
}

export interface AdminEvidenceAddRequest {
  source: AdminManualCreateRequest['source']
  evidence: AdminManualCreateRequest['evidence']
}

export interface AdminEvidence {
  id: string
  claimText: string
  sourceExcerpt: string | null
  locator: string | null
  timeStartSeconds: number | null
  timeEndSeconds: number | null
  confidence: string | null
  visibility: Visibility
  updatedAt: string
  source: AdminSource
}

export interface AdminRelation {
  evidenceCount?: number
  evidenceDeferred?: boolean
  id: string
  description: string | null
  status: EditorialStatus
  visibility: Visibility
  updatedAt: string
  relationType: RelationTypeItem
  entity: AdminEntityListItem
  evidence: AdminEvidence[]
}

export interface AdminRevision {
  id: string
  number: number
  snapshot: unknown
  message: string | null
  editorLabel: string | null
  createdAt: string
}

export interface AdminEntityDetail extends AdminEntityListItem {
  hierarchy?: EntityHierarchy
  obsidianReferences?: import('./obsidian.js').ObsidianReferences
  bodyMarkdown: string
  aliases: string[]
  createdAt: string
  publishedAt: string | null
  evidence: AdminEvidence[]
  outgoingRelations: AdminRelation[]
  incomingRelations: AdminRelation[]
  revisions: AdminRevision[]
}

export interface AdminEntityPatch {
  title: string
  summary: string | null
  bodyMarkdown: string
  kind: EntityKind
  placeKind: PlaceKind | null
  aliases: string[]
  tags: string[]
  visibility: Visibility
  expectedUpdatedAt: string
  revisionMessage?: string | null
}

export interface AdminWorkflowRequest {
  expectedUpdatedAt: string
  revisionMessage?: string | null
}

export interface AdminRelationPatch {
  description: string | null
  visibility: Visibility
  expectedUpdatedAt: string
  relationCode?: string
  reverse?: boolean
}

export interface AdminSourcePatch {
  kind: SourceKind
  label: string
  externalId: string | null
  url: string | null
  authorLabel: string | null
  publishedAt: string | null
  visibility: Visibility
  expectedUpdatedAt: string
}

export interface AdminEvidencePatch {
  claimText: string
  sourceExcerpt: string | null
  locator: string | null
  timeStartSeconds: number | null
  timeEndSeconds: number | null
  confidence: number | null
  visibility: Visibility
  expectedUpdatedAt: string
}

export interface AdminStats {
  byStatus: Record<EditorialStatus, number>
  byVisibility: Record<Visibility, number>
  sources: number
  relations: number
}

export type IngestionOutcome = 'NEW' | 'UNCHANGED' | 'MODIFIED'
export interface IngestionPage<T> { items: T[]; total: number; page: number; pageSize: number }
export interface IngestionSourceSummary { id: string; kind: SourceKind; label: string }
export interface AdminIngestionBatch {
  id: string; label: string; formatVersion: number; receivedCount: number; newCount: number;
  unchangedCount: number; modifiedCount: number; warningCount: number; createdAt: string;
  sourceCount: number; sourceKinds: SourceKind[]; sources: IngestionSourceSummary[];
}
export interface AdminIngestionItem {
  id: string; itemId: string; batchId: string; ordinal: number; outcome: IngestionOutcome;
  title: string | null; locator: string | null; contentType: string; externalId: string | null;
  observedAt: string | null; ingestedAt: string; version: number; contentHash: string; source: IngestionSourceSummary;
}
export interface AdminIngestionItemDetail extends AdminIngestionItem {
  content: string; metadata: unknown; originBatchId: string; snapshotIngestedAt: string;
  versions: Array<{ id: string; version: number; contentHash: string; ingestedAt: string }>;
}

export type IngestionMatchStatus = 'EXACT' | 'AMBIGUOUS' | 'POSSIBLE' | 'NONE'
export type IngestionMatchReason = 'SAME_SOURCE_AND_LOCATOR' | 'EXACT_TITLE' | 'EXACT_ALIAS' |
  'TITLE_TO_SLUG' | 'EXTERNAL_ID_TO_SLUG' | 'SIMILAR_TITLE' | 'SIMILAR_ALIAS'
export interface IngestionMatchCandidate {
  id: string; slug: string; title: string; kind: EntityKind; placeKind: PlaceKind | null;
  aliases: string[]; status: EditorialStatus; visibility: Visibility;
  score: number; reasons: IngestionMatchReason[];
}
export interface IngestionMatches {
  status: IngestionMatchStatus; candidates: IngestionMatchCandidate[];
  searchTruncated: boolean; candidatesTruncated: boolean; evaluatedCount: number;
  searchLimit: number; candidateLimit: number;
  exactCandidateCount: number; strongCandidateCount: number; approximateEvaluatedCount: number;
}

export interface IngestionAssociationEntity {
  id: string; slug: string; title: string; kind: EntityKind; placeKind: PlaceKind | null;
  status: EditorialStatus; visibility: Visibility;
}
export interface IngestionAssociationDecision {
  entity: IngestionAssociationEntity; origin: 'MATCH' | 'MANUAL'; authorLabel: string; decidedAt: string;
}
export interface IngestionAssociationState {
  revision: number; scope: 'EXTERNAL_ID' | 'SNAPSHOT'; confirmed: IngestionAssociationDecision | null;
  invalid: boolean; rejectedCandidateIds: string[]; rejectedCount: number;
  recentRejections: IngestionAssociationDecision[];
}
export interface IngestionAssociationRequest {
  receiptId: string; expectedRevision: number; entityId: string; origin: 'MATCH' | 'MANUAL';
}
export interface IngestionAssociationResetRequest { receiptId: string; expectedRevision: number }
export interface IngestionAssociationSearch { items: IngestionAssociationEntity[]; truncated: boolean; limit: number }

export interface IngestionProposalRequest {
  receiptId: string; expectedRevision: number;
  entity: AdminManualCreateRequest['entity'];
  evidence: Pick<AdminManualCreateRequest['evidence'], 'claimText' | 'sourceExcerpt' | 'locator'>;
}
export interface IngestionProposalPreparation {
  receiptId: string; expectedRevision: number;
  source: { label: string; kind: SourceKind; visibility: Visibility };
  title: string; bodyMarkdown: string; tags: string[];
  sourceExcerpt: string; locator: string | null; warnings: string[];
}
export interface IngestionProposalCreated { entity: IngestionAssociationEntity }

export type IngestionUpdateFields = Pick<AdminEntityPatch, 'title' | 'kind' | 'placeKind' | 'summary' | 'bodyMarkdown' | 'aliases' | 'tags' | 'visibility'>
export interface IngestionUpdatePreparation {
  receiptId: string; version: number; contentHash: string;
  expectedAssociationRevision: number; expectedEntityUpdatedAt: string; alreadyApplied: boolean;
  entity: IngestionUpdateFields & IngestionAssociationEntity & { publishedAt: string | null };
  source: { id: string; label: string; kind: SourceKind; visibility: Visibility };
  staging: { title: string | null; content: string; contentType: string; contentSupported: boolean;
    tags: string[]; tagsAvailable: boolean; locator: string | null; observedAt: string | null };
  evidence: Pick<AdminManualCreateRequest['evidence'], 'claimText' | 'sourceExcerpt' | 'locator'>;
  warnings: string[];
}
export interface IngestionUpdateRequest {
  receiptId: string; targetEntityId: string; expectedAssociationRevision: number; expectedEntityUpdatedAt: string;
  entity: IngestionUpdateFields;
  evidence: Pick<AdminManualCreateRequest['evidence'], 'claimText' | 'sourceExcerpt' | 'locator'>;
}
export interface IngestionUpdateApplied { entity: IngestionAssociationEntity; updatedAt: string; revisionNumber: number }
export * from './obsidian.js'
export * from './reference-qualification.js'
export * from './relation-catalog.js'
export { canonicalRelationEndpoints } from './relation-direction.js'
export * from './images.js'
export * from './editorial-suggestions.js'
export * from './publication-batch.js'
