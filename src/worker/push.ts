import { buildPushPayload } from "@block65/webcrypto-web-push";
import { z } from "zod";
import { ActionError, type Workspace } from "../domain/contracts";
import { appToday, APP_TIME_ZONE } from "../domain/day";
import { visibleItems } from "../domain/selectors";
import { latestDailyBrief } from "../ui/lib/daily-brief";
import { buildScheduledBrief, type BriefPeriod } from "./brief";
import { readWorkspace } from "./service";
import { readMutation } from "./request";

export type PushEnv = {
  DB: D1Database;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
};
const subscriptionSchema = z.strictObject({
  endpoint: z.url().max(2048),
  expirationTime: z.number().nullable().optional(),
  keys: z.strictObject({
    p256dh: z.string().regex(/^[\w-]{87}$/),
    auth: z.string().regex(/^[\w-]{22}$/),
  }),
});
export function allowedPushEndpoint(endpoint: string) {
  const url = new URL(endpoint);
  const host = url.hostname;
  return (
    url.protocol === "https:" &&
    !url.port &&
    !url.username &&
    !url.password &&
    !url.hash &&
    (host === "fcm.googleapis.com" ||
      host === "updates.push.services.mozilla.com" ||
      host === "web.push.apple.com" ||
      host.endsWith(".push.apple.com") ||
      host.endsWith(".notify.windows.com"))
  );
}
type Device = {
  id: string;
  actor_id: string;
  endpoint: string;
  subscription: string;
  overdue_day: string;
  brief_stamp: string;
  morning_brief_day?: string;
  evening_brief_day?: string;
};
export const briefStamp = (state: Workspace, now: number) => {
  const brief = latestDailyBrief(state.notes, now);
  return brief && !brief.previous
    ? `${brief.note.id}:${brief.generatedAt}`
    : "";
};
const hourFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: APP_TIME_ZONE,
  hour: "2-digit",
  hourCycle: "h23",
});
const isNewBrief = (stamp: string, previous: string) =>
  !!stamp &&
  Number(stamp.split(":").at(-1)) > Number(previous.split(":").at(-1) || 0);
export function notificationEvents(
  state: Workspace,
  device: Pick<Device, "overdue_day" | "brief_stamp">,
  now = Date.now(),
) {
  const day = appToday(new Date(now));
  const hour = Number(hourFormatter.format(now));
  const overdue =
    hour >= 8 &&
    device.overdue_day !== day &&
    visibleItems(state).some(
      (item) =>
        !item.completed &&
        item.dueDate &&
        item.dueDate < day &&
        state.lists.some(
          (list) => list.id === item.listId && list.kind === "todo",
        ),
    );
  const stamp = briefStamp(state, now);
  return {
    day,
    overdue,
    stamp,
    brief: isNewBrief(stamp, device.brief_stamp),
  };
}
function configured(env: PushEnv) {
  return !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT);
}
async function sendPayload(
  env: PushEnv,
  device: Device,
  message: { title: string; body: string; tag: string; url: string },
  fetcher = fetch,
) {
  let payload: Awaited<ReturnType<typeof buildPushPayload>>;
  try {
    payload = await buildPushPayload(
      {
        data: JSON.stringify(message),
        options: { ttl: 3600 },
      },
      JSON.parse(device.subscription),
      {
        subject: env.VAPID_SUBJECT!,
        publicKey: env.VAPID_PUBLIC_KEY!,
        privateKey: env.VAPID_PRIVATE_KEY!,
      },
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "push_build_failed",
        name: error instanceof Error ? error.name : "Error",
        message: error instanceof Error ? error.message.slice(0, 120) : "unknown",
      }),
    );
    throw error;
  }
  const response = await fetcher(device.endpoint, {
    ...payload,
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404 || response.status === 410) {
    await env.DB.prepare("DELETE FROM push_subscriptions WHERE id=?")
      .bind(device.id)
      .run();
  }
  if (!response.ok) {
    console.error(
      JSON.stringify({
        event: "push_http_failed",
        status: response.status,
        host: new URL(device.endpoint).hostname,
      }),
    );
    throw new Error("PUSH_DELIVERY_FAILED");
  }
}
async function send(
  env: PushEnv,
  device: Device,
  kind: "brief" | "overdue" | "test",
  fetcher = fetch,
) {
  await sendPayload(
    env,
    device,
    {
      title: "controlfreak",
      body:
        kind === "brief"
          ? "Your saved Dot brief is ready."
          : kind === "overdue"
            ? "You have overdue tasks. Open controlfreak to review."
            : "Notifications are working on this device.",
      tag: `controlfreak-${kind}`,
      url: "/",
    },
    fetcher,
  );
}
export async function handlePush(
  request: Request,
  env: PushEnv,
  actorId: string,
): Promise<Response> {
  const url = new URL(request.url);
  const json = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  if (request.method === "GET")
    return json({
      configured: configured(env),
      publicKey: env.VAPID_PUBLIC_KEY ?? null,
    });
  const input = await readMutation(request);
  if (!configured(env)) return json({ code: "PUSH_NOT_CONFIGURED" }, 503);
  if (url.pathname.endsWith("/subscribe") && request.method === "POST") {
    const parsed = subscriptionSchema.safeParse(input);
    if (!parsed.success || !allowedPushEndpoint(parsed.data.endpoint))
      throw new ActionError("INVALID_SUBSCRIPTION");
    const subscription = parsed.data;
    const state = await readWorkspace(env.DB);
    // New devices start at current state: enabling never sends historical briefs.
    const id = crypto.randomUUID();
    const result = await env.DB.prepare(
      "INSERT INTO push_subscriptions(id,actor_id,endpoint,subscription,overdue_day,brief_stamp,created_at) SELECT ?,?,?,?,?,?,? WHERE (SELECT count(*) FROM push_subscriptions)<5 OR EXISTS(SELECT 1 FROM push_subscriptions WHERE endpoint=? AND actor_id=?) ON CONFLICT(endpoint) DO UPDATE SET subscription=excluded.subscription WHERE actor_id=excluded.actor_id RETURNING id",
    )
      .bind(
        id,
        actorId,
        subscription.endpoint,
        JSON.stringify(subscription),
        appToday(),
        briefStamp(state, Date.now()),
        new Date().toISOString(),
        subscription.endpoint,
        actorId,
      )
      .all();
    if (!result.results.length)
      return json(
        {
          code: "DEVICE_LIMIT",
          message: "Up to five devices. Disable another device first.",
        },
        409,
      );
    return json({ ok: true });
  }
  const endpoint = z
    .strictObject({ endpoint: z.string().max(2048) })
    .safeParse(input);
  if (!endpoint.success) throw new ActionError("INVALID_SUBSCRIPTION");
  const device = await env.DB.prepare(
    "SELECT * FROM push_subscriptions WHERE actor_id=? AND endpoint=?",
  )
    .bind(actorId, endpoint.data.endpoint)
    .first<Device>();
  if (url.pathname.endsWith("/unsubscribe") && request.method === "POST") {
    if (device)
      await env.DB.prepare("DELETE FROM push_subscriptions WHERE id=?")
        .bind(device.id)
        .run();
    return json({ ok: true });
  }
  if (url.pathname.endsWith("/test") && request.method === "POST" && device) {
    await send(env, device, "test");
    return json({ ok: true });
  }
  return json({ code: "NOT_FOUND" }, 404);
}
export async function deliverNotifications(
  env: PushEnv,
  now = Date.now(),
  fetcher = fetch,
) {
  if (!configured(env)) return;
  const devices = await env.DB.prepare(
    "SELECT * FROM push_subscriptions LIMIT 5",
  ).all<Device>();
  if (!devices.results.length) return;
  const state = await readWorkspace(env.DB);
  const pending = notificationEvents(
    state,
    { overdue_day: "", brief_stamp: "" },
    now,
  );
  for (const device of devices.results) {
    const events = {
      ...pending,
      overdue: pending.overdue && device.overdue_day !== pending.day,
      brief: isNewBrief(pending.stamp, device.brief_stamp),
    };
    for (const kind of ["overdue", "brief"] as const) {
      if (!events[kind]) continue;
      const column = kind === "overdue" ? "overdue_day" : "brief_stamp";
      const before =
        kind === "overdue" ? device.overdue_day : device.brief_stamp;
      const after = kind === "overdue" ? events.day : events.stamp;
      // Atomic claim before delivery avoids duplicate notifications from overlapping cron runs.
      const claim = await env.DB.prepare(
        `UPDATE push_subscriptions SET ${column}=? WHERE id=? AND ${column}=?`,
      )
        .bind(after, device.id, before)
        .run();
      if (!claim.meta.changes) continue;
      try {
        await send(env, device, kind, fetcher);
      } catch {
        console.warn(JSON.stringify({ event: "push_delivery_failed", kind }));
      }
    }
  }
}
export async function deliverScheduledBrief(
  env: PushEnv,
  period: BriefPeriod,
  now = Date.now(),
  fetcher = fetch,
) {
  if (!configured(env)) return;
  const devices = await env.DB.prepare(
    "SELECT * FROM push_subscriptions LIMIT 5",
  ).all<Device>();
  if (!devices.results.length) return;
  const state = await readWorkspace(env.DB);
  const brief = buildScheduledBrief(state, period, now);
  const column =
    period === "morning" ? "morning_brief_day" : "evening_brief_day";
  for (const device of devices.results) {
    const before = device[column] ?? "";
    if (before === brief.day) continue;
    // Atomic claim before delivery avoids duplicate notifications from overlapping cron runs.
    const claim = await env.DB.prepare(
      `UPDATE push_subscriptions SET ${column}=? WHERE id=? AND ${column}=?`,
    )
      .bind(brief.day, device.id, before)
      .run();
    if (!claim.meta.changes) continue;
    try {
      await sendPayload(
        env,
        device,
        {
          title: brief.title,
          body: brief.body,
          tag: brief.tag,
          url: "/",
        },
        fetcher,
      );
    } catch {
      console.warn(
        JSON.stringify({
          event: "push_delivery_failed",
          kind: `${period}_brief`,
        }),
      );
    }
  }
}
export async function sendTestScheduledBrief(
  env: PushEnv,
  period: BriefPeriod,
  now = Date.now(),
  fetcher = fetch,
) {
  if (!configured(env))
    return { ok: false as const, code: "PUSH_NOT_CONFIGURED" };
  const devices = await env.DB.prepare(
    "SELECT * FROM push_subscriptions LIMIT 5",
  ).all<Device>();
  const state = await readWorkspace(env.DB);
  const brief = buildScheduledBrief(state, period, now);
  let sent = 0;
  let failed = 0;
  for (const device of devices.results) {
    try {
      await sendPayload(
        env,
        device,
        {
          title: brief.title,
          body: brief.body,
          tag: `${brief.tag}-test`,
          url: "/",
        },
        fetcher,
      );
      sent++;
    } catch {
      failed++;
    }
  }
  return {
    ok: true as const,
    period: brief.period,
    day: brief.day,
    title: brief.title,
    body: brief.body,
    sent,
    failed,
  };
}
