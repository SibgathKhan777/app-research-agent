// Column/row placement of the pipeline stages. Parallel research queries share a column, as do the
// three independent checks that run on the extracted record. Edges follow the code's actual order.
export const POSITION: Record<string, [col: number, row: number]> = {
  input: [0, 0.5], discovery: [0, 2],
  docs_search: [1, 0], auth_research: [1, 1], access_research: [1, 2], mcp_discovery: [1, 3],
  extraction: [2, 1.5],
  mcp_registry: [3, 0.5], grounding: [3, 1.5], consistency: [3, 2.5],
  repair: [4, 0], second_model: [4, 1], scoring: [4, 2], store: [4, 3],
};

export const EDGES: [string, string][] = [
  ["input", "discovery"],
  ["discovery", "docs_search"], ["discovery", "auth_research"], ["discovery", "access_research"], ["discovery", "mcp_discovery"],
  ["docs_search", "extraction"], ["auth_research", "extraction"], ["access_research", "extraction"], ["mcp_discovery", "extraction"],
  ["extraction", "mcp_registry"], ["extraction", "grounding"], ["extraction", "consistency"],
  ["mcp_registry", "repair"], ["grounding", "repair"], ["consistency", "repair"],
  ["repair", "second_model"], ["second_model", "scoring"], ["scoring", "store"],
];

export const COL_W = 200;
export const ROW_H = 74;
