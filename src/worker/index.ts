import { ActionError, type ActionBatch } from "../domain/contracts";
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
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    try {
      const actor = await browserActor(request, env);
      if (url.pathname === "/api/v1/workspace" && request.method === "GET")
        return json(await readWorkspace(env.DB));
      if (url.pathname === "/api/v1/batches" && request.method === "POST") {
        if (
          request.headers.get("Origin") !== url.origin ||
          request.headers.get("Sec-Fetch-Site") === "cross-site"
        )
          throw new ActionError("ORIGIN_REJECTED");
        if (
          request.headers.get("Content-Type")?.split(";")[0] !==
          "application/json"
        )
          return json({ code: "JSON_REQUIRED" }, 415);
        const requestId = request.headers.get("Idempotency-Key");
        if (!requestId) throw new ActionError("INVALID_IDEMPOTENCY_KEY");
        if (Number(request.headers.get("Content-Length")) > 16384)
          return json({ code: "BATCH_TOO_LARGE" }, 413);
        let bytes = 0;
        const chunks: Uint8Array[] = [];
        const reader = request.body?.getReader();
        if (!reader) throw new ActionError("INVALID_BATCH");
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > 16384) {
            await reader.cancel();
            return json({ code: "BATCH_TOO_LARGE" }, 413);
          }
          chunks.push(value);
        }
        const combined = new Uint8Array(bytes);
        let offset = 0;
        for (const chunk of chunks) {
          combined.set(chunk, offset);
          offset += chunk.length;
        }
        let batch: ActionBatch;
        try {
          batch = JSON.parse(new TextDecoder().decode(combined));
        } catch {
          throw new ActionError("INVALID_BATCH");
        }
        return json(await applyBatch(env.DB, actor, batch, requestId));
      }
      if (url.pathname.startsWith("/api/"))
        return json({ code: "NOT_FOUND" }, 404);
      if (!["GET", "HEAD"].includes(request.method))
        return json({ code: "METHOD_NOT_ALLOWED" }, 405);
      const target = url.pathname === "/" ? new URL("/todo", url) : url;
      if (url.pathname === "/")
        return Response.redirect(target.toString(), 302);
      const asset = await env.ASSETS.fetch(request);
      const response = new Response(asset.body, asset);
      for (const [name, value] of Object.entries(headers))
        response.headers.set(name, value);
      return response;
    } catch (error) {
      if (error instanceof ActionError) {
        const status =
          error.code === "UNAUTHENTICATED"
            ? 401
            : error.code === "AUTH_NOT_CONFIGURED"
              ? 503
              : error.code === "FORBIDDEN" || error.code === "ORIGIN_REJECTED"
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
