// Allowed values per field; mirrors research/schema.py (the backend validates edits against the same lists).
export const FIELD_ORDER = [
  "one_liner", "auth_methods", "access_tier", "delivery", "api_styles", "api_breadth",
  "openapi_spec", "official_mcp", "buildability", "main_blocker",
] as const;

export const FIELD_LABEL: Record<string, string> = {
  one_liner: "What it is", auth_methods: "Auth methods", access_tier: "Access tier", delivery: "Delivery",
  api_styles: "API styles", api_breadth: "API breadth", openapi_spec: "OpenAPI spec", official_mcp: "Official MCP",
  buildability: "Buildability", main_blocker: "Main blocker",
};

export const LIST_FIELDS = new Set(["auth_methods", "api_styles"]);
export const BOOL_FIELDS = new Set(["openapi_spec", "official_mcp"]);

export const OPTIONS: Record<string, string[]> = {
  auth_methods: ["oauth2", "api_key", "basic", "bearer_token", "jwt", "session_login", "none", "other"],
  access_tier: ["self_serve_free", "self_serve_trial", "paid_plan", "admin_approval", "partner_gated", "contact_sales", "unknown"],
  delivery: ["hosted_api", "mcp_only", "local_cli", "oss_library", "no_public_api"],
  api_styles: ["rest", "graphql", "soap", "rpc", "websocket", "sdk_only", "none"],
  api_breadth: ["narrow", "medium", "broad", "unknown"],
  buildability: ["ready", "ready_with_friction", "blocked"],
  main_blocker: ["none", "paid_plan_required", "partner_or_sales_gate", "app_review_or_approval", "no_public_api",
    "enterprise_only", "local_only_tool", "unclear_docs", "other"],
};

export const BUILDABILITY = OPTIONS.buildability;
export const pretty = (s: string) => s.replace(/_/g, " ");
