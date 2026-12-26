import { bindings, defineConfig } from "cf/config";

const isProduction = process.env.CONTROLFREAK_DEPLOY_TARGET === "production";
const workerName = isProduction ? "controlfreak" : "controlfreak-preview";
const oauthKvId = process.env.CONTROLFREAK_OAUTH_KV_ID;

// Default hostnames stay disabled until owner-only authentication is configured.
export default defineConfig({
  worker: {
    name: workerName,
    entrypoint: "./src/worker/index.ts",
    compatibilityFlags: ["nodejs_compat"],
    compatibilityDate: "2026-07-30",
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: true,
    },
    env: {
      DB: bindings.d1({
        name: workerName,
        id:
          process.env.CONTROLFREAK_D1_ID ||
          "11111111-1111-4111-8111-111111111111",
      }),
      ASSETS: bindings.assets(),
      AI: bindings.ai(),
      ACCESS_TEAM_DOMAIN: bindings.secret(),
      ACCESS_AUD: bindings.secret(),
      OWNER_EMAIL: bindings.secret(),
      AUTH_MODE: bindings.secret(),
      APP_ORIGIN: bindings.secret(),
      PASSKEY_RP_ID: bindings.secret(),
      VAPID_PUBLIC_KEY: bindings.secret(),
      VAPID_PRIVATE_KEY: bindings.secret(),
      VAPID_SUBJECT: bindings.secret(),
      MCP_ENABLED: bindings.secret(),
      MCP_REDIRECT_URI: bindings.secret(),
      ...(oauthKvId ? { OAUTH_KV: bindings.kv({ id: oauthKvId }) } : {}),
    },
    triggers: [
      { type: "scheduled", schedule: "*/30 * * * *" },
      { type: "scheduled", schedule: "0 22 * * *" },
      { type: "scheduled", schedule: "0 11 * * *" },
    ],
    workersDev: false,
    previewUrls: false,
    observability: { enabled: true, traces: { enabled: true } },
  },
});
