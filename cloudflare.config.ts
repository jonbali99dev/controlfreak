import { bindings, defineConfig } from "cf/config";

// Default hostnames stay disabled until owner-only authentication is configured.
export default defineConfig({
  worker: {
    name: "controlfreak-preview",
    entrypoint: "./src/worker/index.ts",
    compatibilityDate: "2026-07-30",
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: true,
    },
    env: {
      DB: bindings.d1({
        name: "controlfreak-preview",
        id:
          process.env.CONTROLFREAK_D1_ID ||
          "11111111-1111-4111-8111-111111111111",
      }),
      ASSETS: bindings.assets(),
      ACCESS_TEAM_DOMAIN: bindings.secret(),
      ACCESS_AUD: bindings.secret(),
      OWNER_EMAIL: bindings.secret(),
      AUTH_MODE: bindings.secret(),
      APP_ORIGIN: bindings.secret(),
      PASSKEY_RP_ID: bindings.secret(),
    },
    workersDev: false,
    previewUrls: false,
    observability: { enabled: true, traces: { enabled: true } },
  },
});
