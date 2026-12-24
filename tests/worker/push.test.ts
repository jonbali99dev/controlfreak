import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { Miniflare } from "miniflare";
import { readFile } from "node:fs/promises";
import {
  allowedPushEndpoint,
  deliverNotifications,
  deliverScheduledBrief,
  handlePush,
  notificationEvents,
  type PushEnv,
} from "../../src/worker/push";
import {
  briefPeriodForCron,
  buildScheduledBrief,
  EVENING_BRIEF_CRON,
  MORNING_BRIEF_CRON,
} from "../../src/worker/brief";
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
        [
          "0001_lists",
          "0005_notes",
          "0006_push",
          "0007_scheduled_briefs",
        ].map((name) => readFile(`migrations/${name}.sql`, "utf8")),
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
  await env.DB.prepare(
    "INSERT INTO push_subscriptions(id,actor_id,endpoint,subscription,overdue_day,brief_stamp,created_at) VALUES(?,?,?,?,?,?,?)",
  )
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
    expect(init?.redirect).toBe("manual");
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
it("maps Bali morning/evening cron schedules and builds deterministic lock-screen summaries", () => {
  expect(briefPeriodForCron(MORNING_BRIEF_CRON)).toBe("morning");
  expect(briefPeriodForCron(EVENING_BRIEF_CRON)).toBe("evening");
  expect(briefPeriodForCron("*/30 * * * *")).toBeNull();

  // 22:00 UTC on Dec 23 = 06:00 Bali (UTC+8) on Dec 24.
  const baliMorning = Date.parse("2026-12-23T22:00:00Z");
  // 11:00 UTC on Dec 24 = 19:00 Bali (UTC+8) on Dec 24.
  const baliEvening = Date.parse("2026-12-24T11:00:00Z");

  const empty = emptyWorkspace();
  const clearMorning = buildScheduledBrief(empty, "morning", baliMorning);
  expect(clearMorning.day).toBe("2026-12-24");
  expect(clearMorning.title).toBe("controlfreak · Morning brief");
  expect(clearMorning.tag).toBe("controlfreak-morning-brief");
  expect(clearMorning.body).toBe(
    "Day ahead: all clear — no open tasks or active notes.",
  );

  const clearEvening = buildScheduledBrief(empty, "evening", baliEvening);
  expect(clearEvening.day).toBe("2026-12-24");
  expect(clearEvening.title).toBe("controlfreak · Evening brief");
  expect(clearEvening.tag).toBe("controlfreak-evening-brief");
  expect(clearEvening.body).toBe(
    "Wrap-up: all clear — no open tasks or active notes remaining.",
  );

  const populated = emptyWorkspace();
  populated.lists.push(
    {
      id: "todo-list",
      title: "Focus",
      kind: "todo",
      parentId: null,
      projectId: null,
      position: 0,
      revision: 1,
      archivedAt: null,
    },
    {
      id: "shop-list",
      title: "Groceries",
      kind: "shopping",
      parentId: null,
      projectId: null,
      position: 1,
      revision: 1,
      archivedAt: null,
    },
  );
  populated.items.push(
    {
      id: "overdue-item",
      listId: "todo-list",
      parentId: null,
      title: "Secret overdue task",
      description: "",
      dueDate: "2026-12-23",
      urgent: true,
      quantity: "",
      completed: false,
      position: 0,
      revision: 1,
      archivedAt: null,
    },
    {
      id: "today-item",
      listId: "todo-list",
      parentId: null,
      title: "Secret today task",
      description: "",
      dueDate: "2026-12-24",
      urgent: false,
      quantity: "",
      completed: false,
      position: 1,
      revision: 1,
      archivedAt: null,
    },
    {
      id: "active-item",
      listId: "todo-list",
      parentId: null,
      title: "Backlog task",
      description: "",
      dueDate: null,
      urgent: false,
      quantity: "",
      completed: false,
      position: 2,
      revision: 1,
      archivedAt: null,
    },
    {
      id: "done-item",
      listId: "todo-list",
      parentId: null,
      title: "Completed task",
      description: "",
      dueDate: "2026-12-24",
      urgent: true,
      quantity: "",
      completed: true,
      position: 3,
      revision: 1,
      archivedAt: null,
    },
    {
      id: "shopping-item",
      listId: "shop-list",
      parentId: null,
      title: "Milk",
      description: "",
      dueDate: "2026-12-23",
      urgent: true,
      quantity: "1",
      completed: false,
      position: 0,
      revision: 1,
      archivedAt: null,
    },
  );
  populated.notes.push(
    {
      id: "pinned-note",
      title: "Secret pinned note",
      body: "Private details",
      section: "Pinned",
      checklist: [
        { id: "c1", text: "Open check", checked: false },
        { id: "c2", text: "Done check", checked: true },
      ],
      position: 0,
      revision: 1,
      archivedAt: null,
    },
    {
      id: "cf-brief-morning",
      title: "Morning brief · 2026-12-24T06:00:00+08:00",
      body: "Ignored system brief note",
      section: "Daily briefs",
      checklist: [],
      position: 1,
      revision: 1,
      archivedAt: null,
    },
  );

  const morning = buildScheduledBrief(populated, "morning", baliMorning);
  expect(morning.counts).toEqual({
    day: "2026-12-24",
    overdue: 1,
    dueToday: 1,
    urgent: 1,
    activeTasks: 3,
    pinnedNotes: 1,
    activeNotes: 1,
    openChecklistItems: 1,
  });
  expect(morning.body).toBe(
    "Day ahead: 1 overdue, 1 due today, 1 urgent (3 active tasks, 1 pinned note, 1 checklist item).",
  );
  expect(morning.body).not.toContain("Secret");
  expect(morning.body.length).toBeLessThanOrEqual(180);

  const evening = buildScheduledBrief(populated, "evening", baliEvening);
  expect(evening.body).toBe(
    "Wrap-up: 1 overdue, 1 due today, 1 urgent remaining (3 active tasks, 1 pinned note, 1 checklist item).",
  );
  expect(evening.body).not.toContain("Secret");
  expect(evening.body.length).toBeLessThanOrEqual(180);
});
it("delivers scheduled morning/evening briefs once per device per day with atomic claims and opt-in guards", async () => {
  await env.DB.prepare("DELETE FROM push_subscriptions").run();
  const baliMorning = Date.parse("2026-12-23T22:00:00Z");
  const baliEvening = Date.parse("2026-12-24T11:00:00Z");
  const nextMorning = Date.parse("2026-12-24T22:00:00Z");

  // Respects opt-in: zero subscribed devices sends nothing.
  const noDevicePush = vi.fn<typeof fetch>();
  await deliverScheduledBrief(env, "morning", baliMorning, noDevicePush);
  expect(noDevicePush).not.toHaveBeenCalled();

  // Respects server configuration: missing VAPID keys sends nothing.
  await env.DB.prepare(
    "INSERT INTO push_subscriptions(id,actor_id,endpoint,subscription,overdue_day,brief_stamp,created_at) VALUES(?,?,?,?,?,?,?)",
  )
    .bind(
      "sched-device",
      actor.id,
      subscription.endpoint,
      JSON.stringify(subscription),
      "2026-12-23",
      "",
      "2026-12-23",
    )
    .run();
  const unconfiguredPush = vi.fn<typeof fetch>();
  await deliverScheduledBrief(
    { DB: env.DB },
    "morning",
    baliMorning,
    unconfiguredPush,
  );
  expect(unconfiguredPush).not.toHaveBeenCalled();

  // Concurrent morning cron runs send exactly once.
  const fakePush = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(null, { status: 201 }));
  await Promise.all([
    deliverScheduledBrief(env, "morning", baliMorning, fakePush),
    deliverScheduledBrief(env, "morning", baliMorning, fakePush),
  ]);
  expect(fakePush).toHaveBeenCalledTimes(1);

  // Re-running morning on the same Bali day is idempotent.
  await deliverScheduledBrief(env, "morning", baliMorning + 60_000, fakePush);
  expect(fakePush).toHaveBeenCalledTimes(1);

  // Evening brief on the same Bali day delivers independently and atomically.
  await Promise.all([
    deliverScheduledBrief(env, "evening", baliEvening, fakePush),
    deliverScheduledBrief(env, "evening", baliEvening, fakePush),
  ]);
  expect(fakePush).toHaveBeenCalledTimes(2);

  // Next Bali day's morning brief delivers again; 410 removes expired device.
  const gone = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(null, { status: 410 }));
  await deliverScheduledBrief(env, "morning", nextMorning, gone);
  expect(gone).toHaveBeenCalledTimes(1);
  expect(
    (await env.DB.prepare("SELECT * FROM push_subscriptions").all()).results,
  ).toHaveLength(0);
});
