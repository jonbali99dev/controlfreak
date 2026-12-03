import { ActionError } from "../domain/contracts";
export async function readMutation(request: Request): Promise<unknown> {
  const url = new URL(request.url);
  if (
    request.headers.get("Origin") !== url.origin ||
    request.headers.get("Sec-Fetch-Site") === "cross-site"
  )
    throw new ActionError("ORIGIN_REJECTED");
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json")
    throw new ActionError("JSON_REQUIRED");
  const combined = await readBoundedBody(request);
  try {
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(combined),
    );
  } catch {
    throw new ActionError("INVALID_BATCH");
  }
}

export async function readBoundedBody(request: Request, maxBytes = 16384) {
  if (Number(request.headers.get("Content-Length")) > maxBytes)
    throw new ActionError("BATCH_TOO_LARGE");
  const reader = request.body?.getReader();
  if (!reader) throw new ActionError("INVALID_BATCH");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel();
      throw new ActionError("BATCH_TOO_LARGE");
    }
    chunks.push(value);
  }
  const combined = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.length;
  }
  return combined;
}
