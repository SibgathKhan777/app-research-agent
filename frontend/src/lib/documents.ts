import { graphql } from "../gql";

export const ClaimFields = graphql(`
  fragment ClaimFields on Claim {
    id field value confidenceLabel confidenceScore scoreParts scoreCaps grounded verificationStatus flags reviewStatus issues
    evidence { url quote }
    reviews { id action oldValue newValue reviewer note createdAt }
  }
`);

export const IntegrationsQuery = graphql(`
  query Integrations($filter: IntegrationFilterInput, $sort: IntegrationSort!, $desc: Boolean!, $limit: Int!, $offset: Int!) {
    integrations(filter: $filter, sort: $sort, desc: $desc, limit: $limit, offset: $offset) {
      total limit offset
      items {
        slug name category hint docsUrl inComposio oneLiner authMethods accessTier delivery apiStyles apiBreadth
        openapiSpec officialMcp buildability mainBlocker minConfidence pendingReviews flaggedClaims evidenceCount
        mcpOfficial mcpCommunity updatedAt
      }
    }
  }
`);

export const CategoriesQuery = graphql(`
  query Categories { categories { category apps } }
`);

export const IntegrationDetailQuery = graphql(`
  query IntegrationDetail($slug: String!) {
    integration(slug: $slug) {
      slug name category hint docsUrl domains inComposio composioToolkits oneLiner buildability accessTier
      authMethods apiStyles openapiSpec officialMcp mainBlocker minConfidence meanConfidence pendingReviews
      evidenceCount mcpOfficial mcpCommunity updatedAt
      claims { ...ClaimFields }
      mcpServers { id name kind namespace repository endpoints source }
      runs(limit: 10) { id passName model status seconds startedAt finishedAt eventCount error }
    }
  }
`);

export const CompareQuery = graphql(`
  query Compare($filter: IntegrationFilterInput, $limit: Int!) {
    integrations(filter: $filter, sort: NAME, desc: false, limit: $limit, offset: 0) {
      items {
        slug name category oneLiner authMethods accessTier delivery apiStyles apiBreadth openapiSpec officialMcp
        buildability mainBlocker minConfidence pendingReviews evidenceCount mcpOfficial mcpCommunity inComposio docsUrl
      }
    }
  }
`);

export const EvidenceQuery = graphql(`
  query Evidence($filter: EvidenceFilterInput, $limit: Int!, $offset: Int!) {
    evidence(filter: $filter, limit: $limit, offset: $offset) {
      total
      items {
        id url host quote official appSlug appName claimId field value confidenceScore grounded
        verificationStatus reviewStatus scoreParts scoreCaps flags issues
      }
    }
  }
`);

export const McpServersQuery = graphql(`
  query McpServers($kind: String, $q: String, $category: String, $limit: Int!, $offset: Int!) {
    mcpServers(kind: $kind, q: $q, category: $category, limit: $limit, offset: $offset) {
      total
      items { id name kind namespace repository endpoints source appSlug appName category agentSaysOfficialMcp verification }
    }
  }
`);

export const ReviewQueueQuery = graphql(`
  query ReviewQueue($limit: Int!) {
    reviewQueue(limit: $limit) { appSlug appName claim { ...ClaimFields } }
  }
`);

export const ReviewHistoryQuery = graphql(`
  query ReviewHistory($limit: Int!, $offset: Int!) {
    reviewHistory(limit: $limit, offset: $offset) {
      total items { id action oldValue newValue reviewer note createdAt claimId field appSlug appName }
    }
  }
`);

export const ReviewClaimMutation = graphql(`
  mutation ReviewClaim($id: Int!, $input: ReviewInput!) {
    reviewClaim(claimId: $id, input: $input) { ...ClaimFields }
  }
`);

export const ReviewClaimsMutation = graphql(`
  mutation ReviewClaims($ids: [Int!]!, $action: ReviewActionKind!, $reviewer: String!, $note: String!) {
    reviewClaims(claimIds: $ids, action: $action, reviewer: $reviewer, note: $note) { updated { id reviewStatus } errors }
  }
`);
