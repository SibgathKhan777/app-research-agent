import { API_URL, ApiError } from "./api";
import { session } from "./store";
import type { TypedDocumentString } from "../gql/graphql";

export class GraphQLError extends Error {}

/** Typed GraphQL fetch. Documents come from src/gql (codegen), so variables and results are checked. */
export async function gql<R, V>(doc: TypedDocumentString<R, V>, ...[variables]: V extends Record<string, never> ? [] : [V]): Promise<R> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const key = session().apiKey;
  if (key) headers["X-API-Key"] = key;
  const res = await fetch(`${API_URL}/graphql`, {
    method: "POST", headers, body: JSON.stringify({ query: doc.toString(), variables: variables ?? {} }),
  });
  if (!res.ok) throw new ApiError(res.status, res.statusText || `HTTP ${res.status}`);
  const body = (await res.json()) as { data?: R; errors?: { message: string }[] };
  if (body.errors?.length) throw new GraphQLError(body.errors.map((e) => e.message.replace(/^\d{3}: /, "")).join("; "));
  return body.data as R;
}
