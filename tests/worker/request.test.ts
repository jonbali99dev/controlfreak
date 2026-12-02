import { expect, it } from "vitest";
import { readMutation } from "../../src/worker/request";
it("limits streamed bytes even without Content-Length", async () => {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(16384));
      controller.enqueue(new Uint8Array(1));
      controller.close();
    },
  });
  const request = new Request(
    "https://app.test/api/v1/import-previews",
    Object.assign(
      {
        method: "POST",
        headers: {
          Origin: "https://app.test",
          "Content-Type": "application/json",
        },
        body,
      },
      { duplex: "half" },
    ),
  );
  await expect(readMutation(request)).rejects.toThrow("BATCH_TOO_LARGE");
});
it("rejects malformed UTF-8 rather than altering imported text", async () => {
  const request = new Request("https://app.test/api/v1/import-previews", {
    method: "POST",
    headers: { Origin: "https://app.test", "Content-Type": "application/json" },
    body: new Uint8Array([34, 0xff, 34]),
  });
  await expect(readMutation(request)).rejects.toThrow("INVALID_BATCH");
});
