import { bindings, defineConfig } from "cf/config";

const expose = process.env.ENABLE_CONTROLFREAK_OAUTH_PROBE === "1";
const oauthId = process.env.PROBE_OAUTH_KV_ID;
const markerId = process.env.PROBE_MARKERS_KV_ID;

if (expose && (!oauthId || !markerId || oauthId === markerId)) {
  throw new Error("Provide two distinct disposable KV namespace IDs");
}

export default defineConfig({
  worker: {
    name: "controlfreak-oauth-probe",
    entrypoint: "./worker.mjs",
    compatibilityDate: "2026-12-03",
    compatibilityFlags: ["nodejs_compat"],
    env: {
      OAUTH_KV: bindings.kv({ id: oauthId ?? "11111111111141118111111111111111" }),
      PROBE_MARKERS: bindings.kv({ id: markerId ?? "22222222222242228222222222222222" }),
      PROBE_ORIGIN: bindings.secret(),
      PROBE_REDIRECT_URI: bindings.secret(),
      PROBE_OWNER_CODE: bindings.secret(),
      PROBE_EXPIRES_AT: bindings.secret(),
    },
    workersDev: expose,
    previewUrls: false,
  },
});
