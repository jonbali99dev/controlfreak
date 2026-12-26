import {
  ActionError,
  type ActionBatch,
  type Workspace,
} from "../domain/contracts";
import { APP_TIME_ZONE, appToday } from "../domain/day";
import { groupDueDate, visibleItems } from "../domain/selectors";
import { applyBatch, readWorkspace } from "./service";

export type BriefPeriod = "morning" | "evening";

// 06:00 and 19:00 Bali time (Asia/Makassar, UTC+8) in UTC.
export const MORNING_BRIEF_CRON = "0 22 * * *";
export const EVENING_BRIEF_CRON = "0 11 * * *";

export const BRIEF_SECTION = "Daily briefs";
export const BRIEF_AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

const BRIEF_NOTE_IDS = new Set(["cf-brief-morning", "cf-brief-evening"]);

export type BriefAiBinding = {
  run(model: string, inputs: Record<string, unknown>): Promise<unknown>;
};

export type BriefEnv = {
  DB: D1Database;
  AI?: BriefAiBinding;
};

export type BriefSummaryCounts = {
  day: string;
  overdue: number;
  dueToday: number;
  urgent: number;
  activeTasks: number;
  pinnedNotes: number;
  activeNotes: number;
  openChecklistItems: number;
};

export type ScheduledBriefPayload = {
  period: BriefPeriod;
  day: string;
  title: string;
  body: string;
  tag: string;
  counts: BriefSummaryCounts;
};

export type BriefItem = {
  group: "Overdue" | "Today" | "Upcoming" | "Unscheduled" | "Shopping";
  listTitle: string;
  projectTitle: string | null;
  title: string;
  dueDate: string | null;
  urgent: boolean;
  quantity: string;
};

const plural = (
  count: number,
  singular: string,
  pluralForm = `${singular}s`,
) => `${count} ${count === 1 ? singular : pluralForm}`;

export function briefNoteId(period: BriefPeriod): string {
  return period === "morning" ? "cf-brief-morning" : "cf-brief-evening";
}

export function briefTitlePrefix(period: BriefPeriod): string {
  return period === "morning" ? "Morning brief · " : "Evening brief · ";
}

export function formatBriefTimestamp(now = Date.now()): string {
  const local = new Date(now + 8 * 60 * 60_000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}+08:00`;
}

export function briefPeriodForCron(cron: string): BriefPeriod | null {
  if (cron === MORNING_BRIEF_CRON) return "morning";
  if (cron === EVENING_BRIEF_CRON) return "evening";
  return null;
}

export function summarizeWorkspaceForBrief(
  state: Workspace,
  now = Date.now(),
): BriefSummaryCounts {
  const day = appToday(new Date(now));
  const todoListIds = new Set(
    state.lists.filter((list) => list.kind === "todo").map((list) => list.id),
  );
  const openTasks = visibleItems(state).filter(
    (item) => !item.completed && todoListIds.has(item.listId),
  );

  let overdue = 0;
  let dueToday = 0;
  let urgent = 0;
  for (const item of openTasks) {
    if (item.dueDate) {
      if (item.dueDate < day) overdue++;
      else if (item.dueDate === day) dueToday++;
    }
    if (item.urgent) urgent++;
  }

  const notes = (state.notes ?? []).filter(
    (note) => !note.archivedAt && !BRIEF_NOTE_IDS.has(note.id),
  );
  let pinnedNotes = 0;
  let openChecklistItems = 0;
  for (const note of notes) {
    if (note.section.trim().toLowerCase() === "pinned") pinnedNotes++;
    for (const entry of note.checklist ?? []) {
      if (!entry.checked) openChecklistItems++;
    }
  }

  return {
    day,
    overdue,
    dueToday,
    urgent,
    activeTasks: openTasks.length,
    pinnedNotes,
    activeNotes: notes.length,
    openChecklistItems,
  };
}

export function buildScheduledBrief(
  state: Workspace,
  period: BriefPeriod,
  now = Date.now(),
): ScheduledBriefPayload {
  const counts = summarizeWorkspaceForBrief(state, now);
  const title =
    period === "morning"
      ? "controlfreak · Morning brief"
      : "controlfreak · Evening brief";
  const tag = `controlfreak-${period}-brief`;

  const primary: string[] = [];
  if (counts.overdue > 0) primary.push(`${counts.overdue} overdue`);
  if (counts.dueToday > 0) primary.push(`${counts.dueToday} due today`);
  if (counts.urgent > 0) primary.push(`${counts.urgent} urgent`);

  const secondary: string[] = [];
  if (counts.activeTasks > 0)
    secondary.push(plural(counts.activeTasks, "active task"));
  if (counts.pinnedNotes > 0)
    secondary.push(plural(counts.pinnedNotes, "pinned note"));
  else if (counts.activeNotes > 0)
    secondary.push(plural(counts.activeNotes, "active note"));
  if (counts.openChecklistItems > 0)
    secondary.push(plural(counts.openChecklistItems, "checklist item"));

  let body: string;
  if (period === "morning") {
    if (!primary.length) {
      body = secondary.length
        ? `Day ahead: clear of due/urgent items. ${secondary.join(", ")}.`
        : "Day ahead: all clear — no open tasks or active notes.";
    } else {
      body = secondary.length
        ? `Day ahead: ${primary.join(", ")} (${secondary.join(", ")}).`
        : `Day ahead: ${primary.join(", ")}.`;
    }
  } else {
    if (!primary.length) {
      body = secondary.length
        ? `Wrap-up: clear of overdue/today items. ${secondary.join(", ")} remaining.`
        : "Wrap-up: all clear — no open tasks or active notes remaining.";
    } else {
      body = secondary.length
        ? `Wrap-up: ${primary.join(", ")} remaining (${secondary.join(", ")}).`
        : `Wrap-up: ${primary.join(", ")} remaining.`;
    }
  }

  return {
    period,
    day: counts.day,
    title,
    body: body.slice(0, 180),
    tag,
    counts,
  };
}

const BRIEF_GROUP_ORDER: BriefItem["group"][] = [
  "Overdue",
  "Today",
  "Upcoming",
  "Unscheduled",
  "Shopping",
];

export function collectBriefItems(state: Workspace, day: string): BriefItem[] {
  const lists = new Map(state.lists.map((list) => [list.id, list]));
  const projects = new Map(
    state.projects.map((project) => [project.id, project.title]),
  );
  return visibleItems(state)
    .filter((item) => !item.completed)
    .map((item): BriefItem => {
      const list = lists.get(item.listId)!;
      const group: BriefItem["group"] =
        list.kind === "shopping"
          ? "Shopping"
          : groupDueDate(item.dueDate, day);
      return {
        group,
        listTitle: list.title,
        projectTitle: list.projectId
          ? (projects.get(list.projectId) ?? null)
          : null,
        title: item.title,
        dueDate: item.dueDate,
        urgent: item.urgent,
        quantity: item.quantity,
      };
    })
    .sort(
      (a, b) =>
        BRIEF_GROUP_ORDER.indexOf(a.group) -
          BRIEF_GROUP_ORDER.indexOf(b.group) ||
        Number(b.urgent) - Number(a.urgent) ||
        (a.dueDate ?? "").localeCompare(b.dueDate ?? ""),
    );
}

const dateLabelFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: APP_TIME_ZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
});

export function buildFallbackBriefBody(
  period: BriefPeriod,
  day: string,
  items: BriefItem[],
  now = Date.now(),
): string {
  const heading = `${dateLabelFormatter.format(new Date(now))} — ${period === "morning" ? "Morning brief" : "Evening wrap-up"}`;
  if (!items.length) {
    return `${heading}\n\nAll clear — there are no open tasks or shopping items right now.`;
  }
  const lines = [heading, ""];
  for (const group of BRIEF_GROUP_ORDER) {
    const grouped = items.filter((item) => item.group === group);
    if (!grouped.length) continue;
    const summary = grouped
      .slice(0, 8)
      .map((item) => {
        const meta: string[] = [item.listTitle];
        if (item.dueDate) meta.push(`due ${item.dueDate}`);
        if (item.urgent) meta.push("urgent");
        if (item.quantity) meta.push(item.quantity);
        return `${item.title} (${meta.join(", ")})`;
      })
      .join("; ");
    const more = grouped.length > 8 ? ` (+${grouped.length - 8} more)` : "";
    lines.push(`${group}: ${summary}${more}.`);
  }
  return lines.join("\n").slice(0, 7500);
}

function extractAiText(result: unknown): string | null {
  if (!result || typeof result !== "object") return null;
  const record = result as {
    response?: unknown;
    choices?: Array<{ message?: { content?: unknown } }>;
  };
  const raw =
    typeof record.response === "string"
      ? record.response
      : typeof record.choices?.[0]?.message?.content === "string"
        ? record.choices[0].message.content
        : null;
  if (!raw) return null;
  const cleaned = raw.trim().slice(0, 7500);
  return cleaned.length > 0 ? cleaned : null;
}

function buildBriefMessages(
  period: BriefPeriod,
  day: string,
  items: BriefItem[],
  now: number,
) {
  const dateLabel = dateLabelFormatter.format(new Date(now));
  const system =
    period === "morning"
      ? [
          "You write a concise, factual morning task brief for the owner of Controlfreak.",
          "Write 100-180 words of clean plain text (no markdown bold, no hash headings, no code fences).",
          "Identify up to 3 useful priorities for today, highlight overdue or urgent items, dated commitments due today, and relevant shopping, grouped by list or project when helpful.",
          "Say clearly if there are no open priorities. Never invent deadlines, appointments, or progress.",
        ].join(" ")
      : [
          "You write a concise, factual evening wrap-up brief for the owner of Controlfreak.",
          "Write 100-180 words of clean plain text (no markdown bold, no hash headings, no code fences).",
          "Recap what remains open, flag overdue or urgent work, and suggest tomorrow's first steps.",
          "Do not claim something was completed or changed since morning; an absent item is not proof of completion. Say clearly if there are no open priorities. Never invent deadlines or progress.",
        ].join(" ");
  const user = JSON.stringify({
    period,
    date: day,
    dateLabel,
    timeZone: "Asia/Makassar (UTC+8)",
    openItems: items.slice(0, 80),
    truncatedCount: Math.max(0, items.length - 80),
  });
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

export async function generateAndSaveBrief(
  env: BriefEnv,
  period: BriefPeriod,
  now = Date.now(),
) {
  const id = briefNoteId(period);
  const prefix = briefTitlePrefix(period);
  const day = appToday(new Date(now));

  const state = await readWorkspace(env.DB);
  const existing = (state.notes ?? []).find((note) => note.id === id);
  if (
    existing &&
    existing.section !== BRIEF_SECTION &&
    !existing.title.startsWith(prefix)
  ) {
    console.warn(
      JSON.stringify({
        event: "brief_unrelated_note",
        period,
        noteId: id,
      }),
    );
    return { ok: false as const, code: "UNRELATED_NOTE", noteId: id };
  }

  const items = collectBriefItems(state, day);
  let body: string | null = null;
  let source: "workers-ai" | "fallback" = "fallback";
  if (env.AI) {
    try {
      const response = await env.AI.run(BRIEF_AI_MODEL, {
        messages: buildBriefMessages(period, day, items, now),
        max_tokens: 450,
        temperature: 0.3,
      });
      body = extractAiText(response);
      if (body) source = "workers-ai";
      else
        console.warn(
          JSON.stringify({
            event: "brief_ai_fallback",
            period,
            reason: "empty_response",
          }),
        );
    } catch (error) {
      console.warn(
        JSON.stringify({
          event: "brief_ai_fallback",
          period,
          reason:
            error instanceof Error ? error.message.slice(0, 120) : "ai_error",
        }),
      );
    }
  } else {
    console.warn(
      JSON.stringify({
        event: "brief_ai_fallback",
        period,
        reason: "ai_binding_missing",
      }),
    );
  }

  const finalBody = body ?? buildFallbackBriefBody(period, day, items, now);
  const title = `${prefix}${formatBriefTimestamp(now)}`;

  const save = async (attempt: number) => {
    const current =
      attempt === 0
        ? existing
        : ((await readWorkspace(env.DB)).notes ?? []).find(
            (note) => note.id === id,
          );
    if (
      current &&
      current.section !== BRIEF_SECTION &&
      !current.title.startsWith(prefix)
    ) {
      return { ok: false as const, code: "UNRELATED_NOTE", noteId: id };
    }
    const operations: ActionBatch["operations"] = !current
      ? [
          {
            op: "notes.create",
            id,
            data: {
              title,
              body: finalBody,
              section: BRIEF_SECTION,
              checklist: [],
            },
          },
        ]
      : current.archivedAt
        ? [
            {
              op: "notes.restore",
              id,
              expectedRevision: current.revision,
            },
            {
              op: "notes.update",
              id,
              expectedRevision: current.revision + 1,
              data: {
                title,
                body: finalBody,
                section: BRIEF_SECTION,
              },
            },
          ]
        : [
            {
              op: "notes.update",
              id,
              expectedRevision: current.revision,
              data: {
                title,
                body: finalBody,
                section: BRIEF_SECTION,
              },
            },
          ];
    const requestId = `brief-${period}-${day}-${now}-${attempt}`;
    const receipt = await applyBatch(
      env.DB,
      { id: "cloudflare:brief-ai", scopes: ["workspace:write"] },
      { version: 1, operations },
      requestId,
    );
    return { ok: true as const, receipt };
  };

  let saved;
  try {
    saved = await save(0);
  } catch (error) {
    if (error instanceof ActionError && error.code === "REVISION_CONFLICT") {
      saved = await save(1);
    } else {
      throw error;
    }
  }

  if (!saved.ok) return saved;
  console.log(
    JSON.stringify({
      event: "brief_saved",
      period,
      noteId: id,
      source,
      model: source === "workers-ai" ? BRIEF_AI_MODEL : null,
      itemCount: items.length,
      workspaceRevision: saved.receipt.workspaceRevision,
    }),
  );
  return {
    ok: true as const,
    period,
    noteId: id,
    title,
    body: finalBody,
    source,
    model: source === "workers-ai" ? BRIEF_AI_MODEL : null,
    receipt: saved.receipt,
  };
}
