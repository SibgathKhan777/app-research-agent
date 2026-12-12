/* eslint-disable */
import * as types from './graphql';



/**
 * Map of all GraphQL operations in the project.
 *
 * This map has several performance disadvantages:
 * 1. It is not tree-shakeable, so it will include all operations in the project.
 * 2. It is not minifiable, so the string of a GraphQL query will be multiple times inside the bundle.
 * 3. It does not support dead code elimination, so it will add unused operations.
 *
 * Therefore it is highly recommended to use the babel or swc plugin for production.
 * Learn more about it here: https://the-guild.dev/graphql/codegen/plugins/presets/preset-client#reducing-bundle-size
 */
type Documents = {
    "\n  fragment ClaimFields on Claim {\n    id field value confidenceLabel confidenceScore scoreParts scoreCaps grounded verificationStatus flags reviewStatus issues\n    evidence { url quote }\n    reviews { id action oldValue newValue reviewer note createdAt }\n  }\n": typeof types.ClaimFieldsFragmentDoc,
    "\n  query Integrations($filter: IntegrationFilterInput, $sort: IntegrationSort!, $desc: Boolean!, $limit: Int!, $offset: Int!) {\n    integrations(filter: $filter, sort: $sort, desc: $desc, limit: $limit, offset: $offset) {\n      total limit offset\n      items {\n        slug name category hint docsUrl inComposio oneLiner authMethods accessTier delivery apiStyles apiBreadth\n        openapiSpec officialMcp buildability mainBlocker minConfidence pendingReviews flaggedClaims evidenceCount\n        mcpOfficial mcpCommunity updatedAt\n      }\n    }\n  }\n": typeof types.IntegrationsDocument,
    "\n  query Categories { categories { category apps } }\n": typeof types.CategoriesDocument,
    "\n  query IntegrationDetail($slug: String!) {\n    integration(slug: $slug) {\n      slug name category hint docsUrl domains inComposio composioToolkits oneLiner buildability accessTier\n      authMethods apiStyles openapiSpec officialMcp mainBlocker minConfidence meanConfidence pendingReviews\n      evidenceCount mcpOfficial mcpCommunity updatedAt\n      claims { ...ClaimFields }\n      mcpServers { id name kind namespace repository endpoints source }\n      runs(limit: 10) { id passName model status seconds startedAt finishedAt eventCount error }\n    }\n  }\n": typeof types.IntegrationDetailDocument,
    "\n  query Compare($filter: IntegrationFilterInput, $limit: Int!) {\n    integrations(filter: $filter, sort: NAME, desc: false, limit: $limit, offset: 0) {\n      items {\n        slug name category oneLiner authMethods accessTier delivery apiStyles apiBreadth openapiSpec officialMcp\n        buildability mainBlocker minConfidence pendingReviews evidenceCount mcpOfficial mcpCommunity inComposio docsUrl\n      }\n    }\n  }\n": typeof types.CompareDocument,
    "\n  query Evidence($filter: EvidenceFilterInput, $limit: Int!, $offset: Int!) {\n    evidence(filter: $filter, limit: $limit, offset: $offset) {\n      total\n      items {\n        id url host quote official appSlug appName claimId field value confidenceScore grounded\n        verificationStatus reviewStatus scoreParts scoreCaps flags issues\n      }\n    }\n  }\n": typeof types.EvidenceDocument,
    "\n  query McpServers($kind: String, $q: String, $category: String, $limit: Int!, $offset: Int!) {\n    mcpServers(kind: $kind, q: $q, category: $category, limit: $limit, offset: $offset) {\n      total\n      items { id name kind namespace repository endpoints source appSlug appName category agentSaysOfficialMcp verification }\n    }\n  }\n": typeof types.McpServersDocument,
    "\n  query ReviewQueue($limit: Int!) {\n    reviewQueue(limit: $limit) { appSlug appName claim { ...ClaimFields } }\n  }\n": typeof types.ReviewQueueDocument,
    "\n  query ReviewHistory($limit: Int!, $offset: Int!) {\n    reviewHistory(limit: $limit, offset: $offset) {\n      total items { id action oldValue newValue reviewer note createdAt claimId field appSlug appName }\n    }\n  }\n": typeof types.ReviewHistoryDocument,
    "\n  mutation ReviewClaim($id: Int!, $input: ReviewInput!) {\n    reviewClaim(claimId: $id, input: $input) { ...ClaimFields }\n  }\n": typeof types.ReviewClaimDocument,
    "\n  mutation ReviewClaims($ids: [Int!]!, $action: ReviewActionKind!, $reviewer: String!, $note: String!) {\n    reviewClaims(claimIds: $ids, action: $action, reviewer: $reviewer, note: $note) { updated { id reviewStatus } errors }\n  }\n": typeof types.ReviewClaimsDocument,
};
const documents: Documents = {
    "\n  fragment ClaimFields on Claim {\n    id field value confidenceLabel confidenceScore scoreParts scoreCaps grounded verificationStatus flags reviewStatus issues\n    evidence { url quote }\n    reviews { id action oldValue newValue reviewer note createdAt }\n  }\n": types.ClaimFieldsFragmentDoc,
    "\n  query Integrations($filter: IntegrationFilterInput, $sort: IntegrationSort!, $desc: Boolean!, $limit: Int!, $offset: Int!) {\n    integrations(filter: $filter, sort: $sort, desc: $desc, limit: $limit, offset: $offset) {\n      total limit offset\n      items {\n        slug name category hint docsUrl inComposio oneLiner authMethods accessTier delivery apiStyles apiBreadth\n        openapiSpec officialMcp buildability mainBlocker minConfidence pendingReviews flaggedClaims evidenceCount\n        mcpOfficial mcpCommunity updatedAt\n      }\n    }\n  }\n": types.IntegrationsDocument,
    "\n  query Categories { categories { category apps } }\n": types.CategoriesDocument,
    "\n  query IntegrationDetail($slug: String!) {\n    integration(slug: $slug) {\n      slug name category hint docsUrl domains inComposio composioToolkits oneLiner buildability accessTier\n      authMethods apiStyles openapiSpec officialMcp mainBlocker minConfidence meanConfidence pendingReviews\n      evidenceCount mcpOfficial mcpCommunity updatedAt\n      claims { ...ClaimFields }\n      mcpServers { id name kind namespace repository endpoints source }\n      runs(limit: 10) { id passName model status seconds startedAt finishedAt eventCount error }\n    }\n  }\n": types.IntegrationDetailDocument,
    "\n  query Compare($filter: IntegrationFilterInput, $limit: Int!) {\n    integrations(filter: $filter, sort: NAME, desc: false, limit: $limit, offset: 0) {\n      items {\n        slug name category oneLiner authMethods accessTier delivery apiStyles apiBreadth openapiSpec officialMcp\n        buildability mainBlocker minConfidence pendingReviews evidenceCount mcpOfficial mcpCommunity inComposio docsUrl\n      }\n    }\n  }\n": types.CompareDocument,
    "\n  query Evidence($filter: EvidenceFilterInput, $limit: Int!, $offset: Int!) {\n    evidence(filter: $filter, limit: $limit, offset: $offset) {\n      total\n      items {\n        id url host quote official appSlug appName claimId field value confidenceScore grounded\n        verificationStatus reviewStatus scoreParts scoreCaps flags issues\n      }\n    }\n  }\n": types.EvidenceDocument,
    "\n  query McpServers($kind: String, $q: String, $category: String, $limit: Int!, $offset: Int!) {\n    mcpServers(kind: $kind, q: $q, category: $category, limit: $limit, offset: $offset) {\n      total\n      items { id name kind namespace repository endpoints source appSlug appName category agentSaysOfficialMcp verification }\n    }\n  }\n": types.McpServersDocument,
    "\n  query ReviewQueue($limit: Int!) {\n    reviewQueue(limit: $limit) { appSlug appName claim { ...ClaimFields } }\n  }\n": types.ReviewQueueDocument,
    "\n  query ReviewHistory($limit: Int!, $offset: Int!) {\n    reviewHistory(limit: $limit, offset: $offset) {\n      total items { id action oldValue newValue reviewer note createdAt claimId field appSlug appName }\n    }\n  }\n": types.ReviewHistoryDocument,
    "\n  mutation ReviewClaim($id: Int!, $input: ReviewInput!) {\n    reviewClaim(claimId: $id, input: $input) { ...ClaimFields }\n  }\n": types.ReviewClaimDocument,
    "\n  mutation ReviewClaims($ids: [Int!]!, $action: ReviewActionKind!, $reviewer: String!, $note: String!) {\n    reviewClaims(claimIds: $ids, action: $action, reviewer: $reviewer, note: $note) { updated { id reviewStatus } errors }\n  }\n": types.ReviewClaimsDocument,
};

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ClaimFields on Claim {\n    id field value confidenceLabel confidenceScore scoreParts scoreCaps grounded verificationStatus flags reviewStatus issues\n    evidence { url quote }\n    reviews { id action oldValue newValue reviewer note createdAt }\n  }\n"): typeof import('./graphql').ClaimFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Integrations($filter: IntegrationFilterInput, $sort: IntegrationSort!, $desc: Boolean!, $limit: Int!, $offset: Int!) {\n    integrations(filter: $filter, sort: $sort, desc: $desc, limit: $limit, offset: $offset) {\n      total limit offset\n      items {\n        slug name category hint docsUrl inComposio oneLiner authMethods accessTier delivery apiStyles apiBreadth\n        openapiSpec officialMcp buildability mainBlocker minConfidence pendingReviews flaggedClaims evidenceCount\n        mcpOfficial mcpCommunity updatedAt\n      }\n    }\n  }\n"): typeof import('./graphql').IntegrationsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Categories { categories { category apps } }\n"): typeof import('./graphql').CategoriesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query IntegrationDetail($slug: String!) {\n    integration(slug: $slug) {\n      slug name category hint docsUrl domains inComposio composioToolkits oneLiner buildability accessTier\n      authMethods apiStyles openapiSpec officialMcp mainBlocker minConfidence meanConfidence pendingReviews\n      evidenceCount mcpOfficial mcpCommunity updatedAt\n      claims { ...ClaimFields }\n      mcpServers { id name kind namespace repository endpoints source }\n      runs(limit: 10) { id passName model status seconds startedAt finishedAt eventCount error }\n    }\n  }\n"): typeof import('./graphql').IntegrationDetailDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Compare($filter: IntegrationFilterInput, $limit: Int!) {\n    integrations(filter: $filter, sort: NAME, desc: false, limit: $limit, offset: 0) {\n      items {\n        slug name category oneLiner authMethods accessTier delivery apiStyles apiBreadth openapiSpec officialMcp\n        buildability mainBlocker minConfidence pendingReviews evidenceCount mcpOfficial mcpCommunity inComposio docsUrl\n      }\n    }\n  }\n"): typeof import('./graphql').CompareDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Evidence($filter: EvidenceFilterInput, $limit: Int!, $offset: Int!) {\n    evidence(filter: $filter, limit: $limit, offset: $offset) {\n      total\n      items {\n        id url host quote official appSlug appName claimId field value confidenceScore grounded\n        verificationStatus reviewStatus scoreParts scoreCaps flags issues\n      }\n    }\n  }\n"): typeof import('./graphql').EvidenceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query McpServers($kind: String, $q: String, $category: String, $limit: Int!, $offset: Int!) {\n    mcpServers(kind: $kind, q: $q, category: $category, limit: $limit, offset: $offset) {\n      total\n      items { id name kind namespace repository endpoints source appSlug appName category agentSaysOfficialMcp verification }\n    }\n  }\n"): typeof import('./graphql').McpServersDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ReviewQueue($limit: Int!) {\n    reviewQueue(limit: $limit) { appSlug appName claim { ...ClaimFields } }\n  }\n"): typeof import('./graphql').ReviewQueueDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ReviewHistory($limit: Int!, $offset: Int!) {\n    reviewHistory(limit: $limit, offset: $offset) {\n      total items { id action oldValue newValue reviewer note createdAt claimId field appSlug appName }\n    }\n  }\n"): typeof import('./graphql').ReviewHistoryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ReviewClaim($id: Int!, $input: ReviewInput!) {\n    reviewClaim(claimId: $id, input: $input) { ...ClaimFields }\n  }\n"): typeof import('./graphql').ReviewClaimDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ReviewClaims($ids: [Int!]!, $action: ReviewActionKind!, $reviewer: String!, $note: String!) {\n    reviewClaims(claimIds: $ids, action: $action, reviewer: $reviewer, note: $note) { updated { id reviewStatus } errors }\n  }\n"): typeof import('./graphql').ReviewClaimsDocument;


export function graphql(source: string) {
  return (documents as any)[source] ?? {};
}
