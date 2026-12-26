import { briefPeriodForCron, generateAndSaveBrief } from "./brief";
import {
  deliverNotifications,
  deliverScheduledBrief,
  handlePush,
} from "./push";
export { ControlfreakControl } from "./control-workflow";
import { ActionError, type ActionBatch } from "../domain/contracts";
import { createPreview, applyPreview, undoImport } from "./imports";
import { readMutation } from "./request";
import { handlePasskeyAuth, authSettings } from "./passkeys";
import { passkeyPage, safeAuthAsset } from "./passkey-page";
import { handleMcpRequest, isMcpRoute } from "./mcp";
import { browserActor } from "./browser-auth";
import { applyBatch, readWorkspace } from "./service";
// Infer bindings directly from the typed deployment configuration.
import type { InferEnv, UnwrapConfig } from "cf/config";
import type config from "../../cloudflare.config";
type WorkerConfig = UnwrapConfig<UnwrapConfig<typeof config>["worker"]>;
export type Env = InferEnv<WorkerConfig>;
const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
};
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers });
export default {
  async scheduled(
    event: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ) {
    const now = event.scheduledTime || Date.now();
    const period = briefPeriodForCron(event.cron);
    if (period) {
      ctx.waitUntil(
        generateAndSaveBrief(env, period, Date.now())
          .catch((error) => {
            console.error(
              JSON.stringify({
                event: "brief_generation_failed",
                period,
                message:
                  error instanceof Error
                    ? error.message.slice(0, 120)
                    : "unknown",
              }),
            );
          })
          .then(() => deliverScheduledBrief(env, period, now)),
      );
      return;
    }
    ctx.waitUntil(deliverNotifications(env, now));
  },
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (isMcpRoute(url.pathname))
        return await handleMcpRequest(request, env, ctx);
      if (env.AUTH_MODE === "passkey") {
        authSettings(request, env);
        const auth = await handlePasskeyAuth(request, env);
        if (auth) return auth;
        if (url.pathname === "/auth" && request.method === "GET")
          return new Response(passkeyPage, {
            headers: {
              ...headers,
              "Content-Type": "text/html;charset=utf-8",
              "Referrer-Policy": "no-referrer",
            },
          });
        if (
          ["/auth/client.js", "/auth/webauthn.js", "/auth/login.css"].includes(
            url.pathname,
          ) &&
          ["GET", "HEAD"].includes(request.method)
        ) {
          const asset = await safeAuthAsset(
            await env.ASSETS.fetch(request),
            url.pathname,
          );
          const result = new Response(asset.body, asset);
          for (const [name, value] of Object.entries(headers))
            result.headers.set(name, value);
          return result;
        }
      }
      const actor = await browserActor(request, env);
      if (
        [
          "/api/v1/push",
          "/api/v1/push/subscribe",
          "/api/v1/push/unsubscribe",
          "/api/v1/push/test",
        ].includes(url.pathname)
      )
        return await handlePush(request, env, actor.id);
      if (url.pathname === "/api/v1/workspace" && request.method === "GET")
        return json(await readWorkspace(env.DB));
      if (url.pathname === "/api/v1/batches" && request.method === "POST") {
        const batch = (await readMutation(request)) as ActionBatch;
        const requestId = request.headers.get("Idempotency-Key");
        if (!requestId) throw new ActionError("INVALID_IDEMPOTENCY_KEY");
        return json(await applyBatch(env.DB, actor, batch, requestId));
      }
      if (
        url.pathname === "/api/v1/import-previews" &&
        request.method === "POST"
      )
        return json(
          await createPreview(env.DB, actor, await readMutation(request)),
        );
      const apply = url.pathname.match(
        /^\/api\/v1\/import-previews\/([a-zA-Z0-9_-]{1,80})\/apply$/,
      );
      const undo = url.pathname.match(
        /^\/api\/v1\/batches\/([a-zA-Z0-9_-]{1,80})\/undo$/,
      );
      if ((apply || undo) && request.method === "POST") {
        const input = await readMutation(request);
        if (
          !input ||
          typeof input !== "object" ||
          Array.isArray(input) ||
          Object.keys(input).length
        )
          throw new ActionError("INVALID_BATCH");
        return json(
          apply
            ? await applyPreview(env.DB, actor, apply[1])
            : await undoImport(env.DB, actor, undo![1]),
        );
      }
      if (url.pathname.startsWith("/api/"))
        return json({ code: "NOT_FOUND" }, 404);
      if (!["GET", "HEAD"].includes(request.method))
        return json({ code: "METHOD_NOT_ALLOWED" }, 405);
      const asset = await env.ASSETS.fetch(request);
      const response = new Response(asset.body, asset);
      for (const [name, value] of Object.entries(headers))
        response.headers.set(name, value);
      return response;
    } catch (error) {
      if (error instanceof ActionError) {
        if (
          error.code === "UNAUTHENTICATED" &&
          env.AUTH_MODE === "passkey" &&
          request.method === "GET" &&
          !url.pathname.startsWith("/api/") &&
          request.headers.get("Accept")?.includes("text/html")
        ) {
          const login = new URL("/auth", url);
          login.searchParams.set("returnTo", url.pathname);
          return new Response(null, {
            status: 302,
            headers: { ...headers, Location: login.toString() },
          });
        }
        const status =
          error.code === "AUTH_RATE_LIMIT"
            ? 429
            : error.code === "UNAUTHENTICATED"
              ? 401
              : error.code === "BATCH_TOO_LARGE"
                ? 413
                : error.code === "JSON_REQUIRED"
                  ? 415
                  : error.code === "PREVIEW_EXPIRED"
                    ? 410
                    : error.code.endsWith("_NOT_FOUND")
                      ? 404
                      : error.code === "AUTH_NOT_CONFIGURED"
                        ? 503
                        : error.code === "FORBIDDEN" ||
                            error.code === "ORIGIN_REJECTED"
                          ? 403
                          : error.code.includes("CONFLICT")
                            ? 409
                            : error.code === "PERSISTENCE_FAILED"
                              ? 503
                              : 400;
        return json(
          {
            code: error.code,
            ...(error.operationIndex === undefined
              ? {}
              : { operationIndex: error.operationIndex }),
          },
          status,
        );
      }
      // Avoid request bodies, identities and list text in diagnostics.
      console.error(
        JSON.stringify({
          event: "request_failed",
          path: url.pathname.startsWith("/api/") ? url.pathname : "asset",
        }),
      );
      return json({ code: "INTERNAL_ERROR" }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
