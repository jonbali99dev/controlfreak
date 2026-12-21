import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { Miniflare } from "miniflare";
import { readFile } from "node:fs/promises";
import {
  allowedPushEndpoint,
  deliverNotifications,
  handlePush,
  notificationEvents,
  type PushEnv,
} from "../../src/worker/push";
import { emptyWorkspace, groupsDates } from "../../src/domain/selectors";
import { appToday } from "../../src/domain/day";
import { applyBatch } from "../../src/worker/service";
import { runControlCommand } from "../../src/worker/control";
let runtime: Miniflare;
let env: PushEnv;
let subscription: { endpoint: string; keys: { p256dh: string; auth: string } };
const now = Date.parse("2026-12-06T00:30:00Z");
const actor = { id: "owner", scopes: ["workspace:write" as const] };
const base64 = (bytes: ArrayBuffer) => Buffer.from(bytes).toString("base64url");
beforeAll(async () => {
  runtime = new Miniflare({
    modules: true,
    script: 'export default { fetch() { return new Response("ok"); } }',
    d1Databases: ["DB"],
  });
  const db = (await runtime.getD1Database("DB")) as unknown as D1Database;
  await db.exec(
    (
      await Promise.all(
        ["0001_lists", "0005_notes", "0006_push"].map((name) =>
          readFile(`migrations/${name}.sql`, "utf8"),
        ),
      )
    )
      .join(" ")
      .split("\n")
      .filter((line) => !line.startsWith("--"))
      .join(" "),
  );
  const vapid = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const privateKey = await crypto.subtle.exportKey("jwk", vapid.privateKey);
  const client = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  env = {
    DB: db,
    VAPID_PUBLIC_KEY: base64(
      await crypto.subtle.exportKey("raw", vapid.publicKey),
    ),
    VAPID_PRIVATE_KEY: privateKey.d!,
    VAPID_SUBJECT: "https://example.com",
  };
  subscription = {
    endpoint: "https://fcm.googleapis.com/test",
    keys: {
      p256dh: base64(await crypto.subtle.exportKey("raw", client.publicKey)),
      auth: base64(crypto.getRandomValues(new Uint8Array(16)).buffer),
    },
  };
});
afterAll(async () => runtime?.dispose());
function mutation(path: string, body: unknown) {
  return new Request(`https://example.com/api/v1/push/${path}`, {
    method: "POST",
    headers: {
      Origin: "https://example.com",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}
it("aligns app, grouping and implicit sweep across the Sydney/Shanghai midnight gap", async () => {
  const instant = new Date("2026-12-02T14:00:00Z");
  expect(appToday(instant)).toBe("2026-12-02");
  expect(groupsDates("2026-12-02", instant.toISOString())).toBe("Today");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(instant);
  try {
    expect(await runControlCommand(env.DB, { action: "sweep" })).toMatchObject({
      on: "2026-12-02",
    });
  } finally {
    vi.useRealTimers();
  }
  expect(appToday(new Date("2026-12-02T16:00:00Z"))).toBe("2026-12-03");
});
it("rejects cross-origin, non-push destinations and malformed subscriptions", async () => {
  expect(allowedPushEndpoint("https://127.0.0.1/internal")).toBe(false);
  expect(allowedPushEndpoint("https://fcm.googleapis.com.evil.test/foo")).toBe(
    false,
  );
  expect(allowedPushEndpoint("https://fcm.googleapis.com:443/foo")).toBe(true);
  expect(allowedPushEndpoint("https://web.push.apple.com/foo")).toBe(true);
  expect(allowedPushEndpoint("http://fcm.googleapis.com/foo")).toBe(false);
  await expect(
    handlePush(
      mutation("subscribe", {
        ...subscription,
        endpoint: "https://example.com",
      }),
      env,
      actor.id,
    ),
  ).rejects.toThrow("INVALID_SUBSCRIPTION");
  await expect(
    handlePush(
      new Request(mutation("subscribe", subscription), {
        headers: {
          Origin: "https://evil.test",
          "Content-Type": "application/json",
        },
      }),
      env,
      actor.id,
    ),
  ).rejects.toThrow("ORIGIN_REJECTED");
});
it("sends saved fresh briefs and visible overdue tasks once using encrypted Web Push, expires revoked devices", async () => {
  await applyBatch(
    env.DB,
    actor,
    {
      version: 1,
      operations: [
        {
          op: "lists.create",
          id: "list",
          data: { title: "Home", kind: "todo" },
        },
        {
          op: "items.create",
          id: "task",
          data: {
            title: "Private task title",
            listId: "list",
            dueDate: "2026-12-04",
          },
        },
        {
          op: "notes.create",
          id: "cf-brief-morning",
          data: {
            title: "Morning brief · 2026-12-06T08:00:00+08:00",
            body: "Private brief text",
            section: "Daily briefs",
          },
        },
      ],
    },
    "push-seed",
  );
  await env.DB.prepare("INSERT INTO push_subscriptions VALUES(?,?,?,?,?,?,?)")
    .bind(
      "device",
      actor.id,
      subscription.endpoint,
      JSON.stringify(subscription),
      "2026-12-05",
      "",
      "2026-12-05",
    )
    .run();
  const fakePush = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(null, { status: 201 }));
  await Promise.all([
    deliverNotifications(env, now, fakePush),
    deliverNotifications(env, now, fakePush),
  ]);
  expect(fakePush).toHaveBeenCalledTimes(2);
  for (const [endpoint, init] of fakePush.mock.calls) {
    expect(endpoint).toBe(subscription.endpoint);
    expect(new Headers(init?.headers).get("Content-Encoding")).toBe(
      "aes128gcm",
    );
    expect(new Headers(init?.headers).get("Authorization")).toMatch(/^vapid /);
    expect(init?.redirect).toBe("error");
  }
  await deliverNotifications(env, now + 30 * 60_000, fakePush);
  expect(fakePush).toHaveBeenCalledTimes(2);
  const gone = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(null, { status: 410 }));
  await deliverNotifications(env, now + 86_400_000, gone);
  expect(gone).toHaveBeenCalledTimes(1);
  expect(
    (await env.DB.prepare("SELECT * FROM push_subscriptions").all()).results,
  ).toHaveLength(0);
});
it("starts subscriptions at current saved state, supports renewal at the device cap and owner-only deletion", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  try {
    expect(
      (await handlePush(mutation("subscribe", subscription), env, actor.id))
        .status,
    ).toBe(200);
    const fakePush = vi.fn<typeof fetch>();
    await deliverNotifications(env, now, fakePush);
    expect(fakePush).not.toHaveBeenCalled();
    for (let i = 0; i < 4; i++)
      expect(
        (
          await handlePush(
            mutation("subscribe", {
              ...subscription,
              endpoint: subscription.endpoint + i,
            }),
            env,
            actor.id,
          )
        ).status,
      ).toBe(200);
    expect(
      (await handlePush(mutation("subscribe", subscription), env, actor.id))
        .status,
    ).toBe(200);
    expect(
      (
        await handlePush(
          mutation("subscribe", {
            ...subscription,
            endpoint: subscription.endpoint + "over",
          }),
          env,
          actor.id,
        )
      ).status,
    ).toBe(409);
    await handlePush(
      mutation("unsubscribe", { endpoint: subscription.endpoint }),
      env,
      "other",
    );
    expect(
      (await env.DB.prepare("SELECT * FROM push_subscriptions").all()).results,
    ).toHaveLength(5);
    await handlePush(
      mutation("unsubscribe", { endpoint: subscription.endpoint }),
      env,
      actor.id,
    );
    expect(
      (await env.DB.prepare("SELECT * FROM push_subscriptions").all()).results,
    ).toHaveLength(4);
  } finally {
    vi.useRealTimers();
  }
});
it("does not schedule early or stale/future briefs", () => {
  const state = emptyWorkspace();
  expect(
    notificationEvents(state, { overdue_day: "", brief_stamp: "" }, now),
  ).toMatchObject({ overdue: false, brief: false });
  state.notes.push({
    id: "cf-brief-morning",
    title: "Morning brief · 2026-12-04T08:00:00+08:00",
    body: "old",
    section: "Daily briefs",
    position: 0,
    revision: 1,
    archivedAt: null,
    checklist: [],
  });
  expect(
    notificationEvents(state, { overdue_day: "", brief_stamp: "" }, now).brief,
  ).toBe(false);
  state.notes[0].title = "Morning brief · 2026-12-06T08:00:00+08:00";
  expect(
    notificationEvents(
      state,
      { overdue_day: "", brief_stamp: `cf-brief-evening:${now + 60_000}` },
      now,
    ).brief,
  ).toBe(false);
  state.notes[0].title = "Morning brief · 2027-01-01T08:00:00+08:00";
  expect(
    notificationEvents(state, { overdue_day: "", brief_stamp: "" }, now).brief,
  ).toBe(false);
});
