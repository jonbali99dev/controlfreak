export type Scope = "workspace:read" | "workspace:write";
export interface Actor {
  id: string;
  scopes: Scope[];
}
export type Entity = "projects" | "lists" | "items" | "chats";
export interface BaseRecord {
  id: string;
  title: string;
  position: number;
  revision: number;
  archivedAt: string | null;
}
export interface Project extends BaseRecord {
  code: string;
  goal: string;
  stack: string;
  repo: string;
  deployment: string;
  handoff: string;
  activity: boolean;
}
export interface List extends BaseRecord {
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
export interface Workspace {
  revision: number;
  projects: Project[];
  lists: List[];
  items: Item[];
  chats: Chat[];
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
