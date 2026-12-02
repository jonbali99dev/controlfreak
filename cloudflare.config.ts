// Deployment contract; Wrangler's schema-validated configuration is wrangler.jsonc.
// Production and preview MUST have separate D1 bindings and Access applications.
export const cloudflareConfig = {
  configFile: "wrangler.jsonc",
  requiredVariables: ["ACCESS_TEAM_DOMAIN", "ACCESS_AUD", "OWNER_EMAIL"],
  entryRoutes: ["/todo", "/projects", "/shopping"],
  modelCalls: 0,
} as const;
