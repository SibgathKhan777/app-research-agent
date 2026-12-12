/* eslint-disable */
import type { DocumentTypeDecoration } from '@graphql-typed-document-node/core';
/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
export type EvidenceFilterInput = {
  app?: string | null | undefined;
  field?: string | null | undefined;
  grounded?: string | null | undefined;
  issue?: string | null | undefined;
  official?: boolean | null | undefined;
  q?: string | null | undefined;
  reviewStatus?: string | null | undefined;
};

export type IntegrationFilterInput = {
  accessTier?: string | null | undefined;
  apiStyle?: string | null | undefined;
  authMethod?: string | null | undefined;
  buildability?: string | null | undefined;
  category?: string | null | undefined;
  inComposio?: boolean | null | undefined;
  mcp?: string | null | undefined;
  needsReview?: boolean | null | undefined;
  officialMcp?: string | null | undefined;
  openapiSpec?: string | null | undefined;
  q?: string | null | undefined;
};

export type IntegrationSort =
  | 'ACCESS_TIER'
  | 'BUILDABILITY'
  | 'CATEGORY'
  | 'EVIDENCE'
  | 'MCP_COMMUNITY'
  | 'MCP_OFFICIAL'
  | 'MIN_CONFIDENCE'
  | 'NAME'
  | 'PENDING_REVIEWS'
  | 'UPDATED_AT';

export type ReviewActionKind =
  | 'APPROVE'
  | 'EDIT'
  | 'REJECT';

export type ReviewInput = {
  action: ReviewActionKind;
  note?: string;
  reviewer?: string;
  value?: unknown;
};

export type ClaimFieldsFragment = { id: number, field: string, value: unknown, confidenceLabel: string, confidenceScore: number | null, scoreParts: unknown, scoreCaps: Array<string>, grounded: boolean | null, verificationStatus: string, flags: Array<string>, reviewStatus: string, issues: Array<string>, evidence: Array<{ url: string, quote: string }>, reviews: Array<{ id: number, action: string, oldValue: unknown, newValue: unknown, reviewer: string, note: string, createdAt: string }> };

export type IntegrationsQueryVariables = Exact<{
  filter?: IntegrationFilterInput | null | undefined;
  sort: IntegrationSort;
  desc: boolean;
  limit: number;
  offset: number;
}>;


export type IntegrationsQuery = { integrations: { total: number, limit: number, offset: number, items: Array<{ slug: string, name: string, category: string, hint: string, docsUrl: string | null, inComposio: boolean | null, oneLiner: string | null, authMethods: Array<string>, accessTier: string | null, delivery: string | null, apiStyles: Array<string>, apiBreadth: string | null, openapiSpec: string, officialMcp: string, buildability: string | null, mainBlocker: string | null, minConfidence: number | null, pendingReviews: number, flaggedClaims: number, evidenceCount: number, mcpOfficial: number, mcpCommunity: number, updatedAt: string | null }> } };

export type CategoriesQueryVariables = Exact<{ [key: string]: never; }>;


export type CategoriesQuery = { categories: Array<{ category: string, apps: number }> };

export type IntegrationDetailQueryVariables = Exact<{
  slug: string;
}>;


export type IntegrationDetailQuery = { integration: { slug: string, name: string, category: string, hint: string, docsUrl: string | null, domains: Array<string>, inComposio: boolean | null, composioToolkits: Array<string>, oneLiner: string | null, buildability: string | null, accessTier: string | null, authMethods: Array<string>, apiStyles: Array<string>, openapiSpec: string, officialMcp: string, mainBlocker: string | null, minConfidence: number | null, meanConfidence: number | null, pendingReviews: number, evidenceCount: number, mcpOfficial: number, mcpCommunity: number, updatedAt: string | null, claims: Array<{ id: number, field: string, value: unknown, confidenceLabel: string, confidenceScore: number | null, scoreParts: unknown, scoreCaps: Array<string>, grounded: boolean | null, verificationStatus: string, flags: Array<string>, reviewStatus: string, issues: Array<string>, evidence: Array<{ url: string, quote: string }>, reviews: Array<{ id: number, action: string, oldValue: unknown, newValue: unknown, reviewer: string, note: string, createdAt: string }> }>, mcpServers: Array<{ id: number, name: string, kind: string, namespace: string, repository: string | null, endpoints: Array<string>, source: string }>, runs: Array<{ id: number, passName: string, model: string, status: string, seconds: number | null, startedAt: string, finishedAt: string | null, eventCount: number | null, error: string | null }> } | null };

export type CompareQueryVariables = Exact<{
  filter?: IntegrationFilterInput | null | undefined;
  limit: number;
}>;


export type CompareQuery = { integrations: { items: Array<{ slug: string, name: string, category: string, oneLiner: string | null, authMethods: Array<string>, accessTier: string | null, delivery: string | null, apiStyles: Array<string>, apiBreadth: string | null, openapiSpec: string, officialMcp: string, buildability: string | null, mainBlocker: string | null, minConfidence: number | null, pendingReviews: number, evidenceCount: number, mcpOfficial: number, mcpCommunity: number, inComposio: boolean | null, docsUrl: string | null }> } };

export type EvidenceQueryVariables = Exact<{
  filter?: EvidenceFilterInput | null | undefined;
  limit: number;
  offset: number;
}>;


export type EvidenceQuery = { evidence: { total: number, items: Array<{ id: number, url: string, host: string, quote: string, official: boolean | null, appSlug: string, appName: string, claimId: number, field: string, value: unknown, confidenceScore: number | null, grounded: boolean | null, verificationStatus: string, reviewStatus: string, scoreParts: unknown, scoreCaps: Array<string>, flags: Array<string>, issues: Array<string> }> } };

export type McpServersQueryVariables = Exact<{
  kind?: string | null | undefined;
  q?: string | null | undefined;
  category?: string | null | undefined;
  limit: number;
  offset: number;
}>;


export type McpServersQuery = { mcpServers: { total: number, items: Array<{ id: number, name: string, kind: string, namespace: string, repository: string | null, endpoints: Array<string>, source: string, appSlug: string | null, appName: string | null, category: string | null, agentSaysOfficialMcp: string | null, verification: string | null }> } };

export type ReviewQueueQueryVariables = Exact<{
  limit: number;
}>;


export type ReviewQueueQuery = { reviewQueue: Array<{ appSlug: string, appName: string, claim: { id: number, field: string, value: unknown, confidenceLabel: string, confidenceScore: number | null, scoreParts: unknown, scoreCaps: Array<string>, grounded: boolean | null, verificationStatus: string, flags: Array<string>, reviewStatus: string, issues: Array<string>, evidence: Array<{ url: string, quote: string }>, reviews: Array<{ id: number, action: string, oldValue: unknown, newValue: unknown, reviewer: string, note: string, createdAt: string }> } }> };

export type ReviewHistoryQueryVariables = Exact<{
  limit: number;
  offset: number;
}>;


export type ReviewHistoryQuery = { reviewHistory: { total: number, items: Array<{ id: number, action: string, oldValue: unknown, newValue: unknown, reviewer: string, note: string, createdAt: string, claimId: number, field: string, appSlug: string, appName: string }> } };

export type ReviewClaimMutationVariables = Exact<{
  id: number;
  input: ReviewInput;
}>;


export type ReviewClaimMutation = { reviewClaim: { id: number, field: string, value: unknown, confidenceLabel: string, confidenceScore: number | null, scoreParts: unknown, scoreCaps: Array<string>, grounded: boolean | null, verificationStatus: string, flags: Array<string>, reviewStatus: string, issues: Array<string>, evidence: Array<{ url: string, quote: string }>, reviews: Array<{ id: number, action: string, oldValue: unknown, newValue: unknown, reviewer: string, note: string, createdAt: string }> } };

export type ReviewClaimsMutationVariables = Exact<{
  ids: Array<number> | number;
  action: ReviewActionKind;
  reviewer: string;
  note: string;
}>;


export type ReviewClaimsMutation = { reviewClaims: { errors: Array<string>, updated: Array<{ id: number, reviewStatus: string }> } };

export class TypedDocumentString<TResult, TVariables>
  extends String
  implements DocumentTypeDecoration<TResult, TVariables>
{
  __apiType?: NonNullable<DocumentTypeDecoration<TResult, TVariables>['__apiType']>;
  private value: string;
  public __meta__?: Record<string, any> | undefined;

  constructor(value: string, __meta__?: Record<string, any> | undefined) {
    super(value);
    this.value = value;
    this.__meta__ = __meta__;
  }

  override toString(): string & DocumentTypeDecoration<TResult, TVariables> {
    return this.value;
  }
}
export const ClaimFieldsFragmentDoc = new TypedDocumentString(`
    fragment ClaimFields on Claim {
  id
  field
  value
  confidenceLabel
  confidenceScore
  scoreParts
  scoreCaps
  grounded
  verificationStatus
  flags
  reviewStatus
  issues
  evidence {
    url
    quote
  }
  reviews {
    id
    action
    oldValue
    newValue
    reviewer
    note
    createdAt
  }
}
    `, {"fragmentName":"ClaimFields"}) as unknown as TypedDocumentString<ClaimFieldsFragment, unknown>;
export const IntegrationsDocument = new TypedDocumentString(`
    query Integrations($filter: IntegrationFilterInput, $sort: IntegrationSort!, $desc: Boolean!, $limit: Int!, $offset: Int!) {
  integrations(
    filter: $filter
    sort: $sort
    desc: $desc
    limit: $limit
    offset: $offset
  ) {
    total
    limit
    offset
    items {
      slug
      name
      category
      hint
      docsUrl
      inComposio
      oneLiner
      authMethods
      accessTier
      delivery
      apiStyles
      apiBreadth
      openapiSpec
      officialMcp
      buildability
      mainBlocker
      minConfidence
      pendingReviews
      flaggedClaims
      evidenceCount
      mcpOfficial
      mcpCommunity
      updatedAt
    }
  }
}
    `) as unknown as TypedDocumentString<IntegrationsQuery, IntegrationsQueryVariables>;
export const CategoriesDocument = new TypedDocumentString(`
    query Categories {
  categories {
    category
    apps
  }
}
    `) as unknown as TypedDocumentString<CategoriesQuery, CategoriesQueryVariables>;
export const IntegrationDetailDocument = new TypedDocumentString(`
    query IntegrationDetail($slug: String!) {
  integration(slug: $slug) {
    slug
    name
    category
    hint
    docsUrl
    domains
    inComposio
    composioToolkits
    oneLiner
    buildability
    accessTier
    authMethods
    apiStyles
    openapiSpec
    officialMcp
    mainBlocker
    minConfidence
    meanConfidence
    pendingReviews
    evidenceCount
    mcpOfficial
    mcpCommunity
    updatedAt
    claims {
      ...ClaimFields
    }
    mcpServers {
      id
      name
      kind
      namespace
      repository
      endpoints
      source
    }
    runs(limit: 10) {
      id
      passName
      model
      status
      seconds
      startedAt
      finishedAt
      eventCount
      error
    }
  }
}
    fragment ClaimFields on Claim {
  id
  field
  value
  confidenceLabel
  confidenceScore
  scoreParts
  scoreCaps
  grounded
  verificationStatus
  flags
  reviewStatus
  issues
  evidence {
    url
    quote
  }
  reviews {
    id
    action
    oldValue
    newValue
    reviewer
    note
    createdAt
  }
}`) as unknown as TypedDocumentString<IntegrationDetailQuery, IntegrationDetailQueryVariables>;
export const CompareDocument = new TypedDocumentString(`
    query Compare($filter: IntegrationFilterInput, $limit: Int!) {
  integrations(filter: $filter, sort: NAME, desc: false, limit: $limit, offset: 0) {
    items {
      slug
      name
      category
      oneLiner
      authMethods
      accessTier
      delivery
      apiStyles
      apiBreadth
      openapiSpec
      officialMcp
      buildability
      mainBlocker
      minConfidence
      pendingReviews
      evidenceCount
      mcpOfficial
      mcpCommunity
      inComposio
      docsUrl
    }
  }
}
    `) as unknown as TypedDocumentString<CompareQuery, CompareQueryVariables>;
export const EvidenceDocument = new TypedDocumentString(`
    query Evidence($filter: EvidenceFilterInput, $limit: Int!, $offset: Int!) {
  evidence(filter: $filter, limit: $limit, offset: $offset) {
    total
    items {
      id
      url
      host
      quote
      official
      appSlug
      appName
      claimId
      field
      value
      confidenceScore
      grounded
      verificationStatus
      reviewStatus
      scoreParts
      scoreCaps
      flags
      issues
    }
  }
}
    `) as unknown as TypedDocumentString<EvidenceQuery, EvidenceQueryVariables>;
export const McpServersDocument = new TypedDocumentString(`
    query McpServers($kind: String, $q: String, $category: String, $limit: Int!, $offset: Int!) {
  mcpServers(
    kind: $kind
    q: $q
    category: $category
    limit: $limit
    offset: $offset
  ) {
    total
    items {
      id
      name
      kind
      namespace
      repository
      endpoints
      source
      appSlug
      appName
      category
      agentSaysOfficialMcp
      verification
    }
  }
}
    `) as unknown as TypedDocumentString<McpServersQuery, McpServersQueryVariables>;
export const ReviewQueueDocument = new TypedDocumentString(`
    query ReviewQueue($limit: Int!) {
  reviewQueue(limit: $limit) {
    appSlug
    appName
    claim {
      ...ClaimFields
    }
  }
}
    fragment ClaimFields on Claim {
  id
  field
  value
  confidenceLabel
  confidenceScore
  scoreParts
  scoreCaps
  grounded
  verificationStatus
  flags
  reviewStatus
  issues
  evidence {
    url
    quote
  }
  reviews {
    id
    action
    oldValue
    newValue
    reviewer
    note
    createdAt
  }
}`) as unknown as TypedDocumentString<ReviewQueueQuery, ReviewQueueQueryVariables>;
export const ReviewHistoryDocument = new TypedDocumentString(`
    query ReviewHistory($limit: Int!, $offset: Int!) {
  reviewHistory(limit: $limit, offset: $offset) {
    total
    items {
      id
      action
      oldValue
      newValue
      reviewer
      note
      createdAt
      claimId
      field
      appSlug
      appName
    }
  }
}
    `) as unknown as TypedDocumentString<ReviewHistoryQuery, ReviewHistoryQueryVariables>;
export const ReviewClaimDocument = new TypedDocumentString(`
    mutation ReviewClaim($id: Int!, $input: ReviewInput!) {
  reviewClaim(claimId: $id, input: $input) {
    ...ClaimFields
  }
}
    fragment ClaimFields on Claim {
  id
  field
  value
  confidenceLabel
  confidenceScore
  scoreParts
  scoreCaps
  grounded
  verificationStatus
  flags
  reviewStatus
  issues
  evidence {
    url
    quote
  }
  reviews {
    id
    action
    oldValue
    newValue
    reviewer
    note
    createdAt
  }
}`) as unknown as TypedDocumentString<ReviewClaimMutation, ReviewClaimMutationVariables>;
export const ReviewClaimsDocument = new TypedDocumentString(`
    mutation ReviewClaims($ids: [Int!]!, $action: ReviewActionKind!, $reviewer: String!, $note: String!) {
  reviewClaims(claimIds: $ids, action: $action, reviewer: $reviewer, note: $note) {
    updated {
      id
      reviewStatus
    }
    errors
  }
}
    `) as unknown as TypedDocumentString<ReviewClaimsMutation, ReviewClaimsMutationVariables>;