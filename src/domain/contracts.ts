export type Scope =
  | "workspace:read"
  | "workspace:write"
  | "tasks:read"
  | "tasks:add"
  | "tasks:update"
  | "shopping:read"
  | "shopping:add";
export interface Actor {
  id: string;
  scopes: Scope[];
  allowedListIds?: string[];
}
export type Entity = "projects" | "lists" | "items" | "chats" | "notes";
export interface BaseRecord {
  id: string;
  title: string;
  position: number;
  revision: number;
  archivedAt: string | null;
}
export interface Project extends BaseRecord {
  color?: string | null;
  code: string;
  goal: string;
  stack: string;
  repo: string;
  deployment: string;
  handoff: string;
  activity: boolean;
}
export interface List extends BaseRecord {
  showAsTab?: boolean;
  color?: string | null;
  kind: "todo" | "shopping";
  parentId: string | null;
  projectId: string | null;
}
export interface Item extends BaseRecord {
  parentId: string | null;
  description: string;
  urgent: boolean;
  listId: string;
  dueDate: string | null;
  quantity: string;
  completed: boolean;
}
export interface Chat extends BaseRecord {
  projectId: string;
  url: string;
  confirmed: boolean;
}
export interface Note extends BaseRecord {
  body: string;
  section: string;
  checklist: { id: string; text: string; checked: boolean }[];
}
export interface Workspace {
  revision: number;
  projects: Project[];
  lists: List[];
  items: Item[];
  chats: Chat[];
  notes: Note[];
}
export type Operation =
  | { op: `${Entity}.create`; id: string; data: Record<string, unknown> }
  | {
      op: `${Entity}.update`;
      id: string;
      expectedRevision: number;
      data: Record<string, unknown>;
    }
  | {
      op: `${Entity}.archive` | `${Entity}.restore`;
      id: string;
      expectedRevision: number;
    };
export interface ActionBatch {
  version: 1;
  operations: Operation[];
}
export interface BatchReceipt {
  batchId: string;
  appliedCount: number;
  affectedIds: string[];
  workspaceRevision: number;
}
export class ActionError extends Error {
  constructor(
    public code: string,
    public operationIndex?: number,
  ) {
    super(code);
  }
}

// Preserve array order while ignoring JSON object key order on retries.
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value))
    return "[" + value.map(canonicalJson).join(",") + "]";
  if (value !== null && typeof value === "object")
    return (
      "{" +
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => JSON.stringify(k) + ":" + canonicalJson(v))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}
