import type { Workspace } from "./contracts";
export const emptyWorkspace = (): Workspace => ({
  revision: 0,
  projects: [],
  lists: [],
  items: [],
  chats: [],
  notes: [],
});
const sydneyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Australia/Sydney",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const sydneyToday = (instant = new Date().toISOString()) =>
  sydneyFormatter.format(new Date(instant));
export function groupDueDate(dueDate: string | null, today: string) {
  return !dueDate
    ? "Unscheduled"
    : dueDate < today
      ? "Overdue"
      : dueDate === today
        ? "Today"
        : "Upcoming";
}
export const groupsDates = (
  dueDate: string | null,
  instant = new Date().toISOString(),
) => groupDueDate(dueDate, sydneyToday(instant));
export function dueCounts(state: Workspace, today: string) {
  const byList = new Map<string, number>();
  const lists = new Map(state.lists.map((list) => [list.id, list]));
  let all = 0;
  for (const item of visibleItems(state)) {
    const list = lists.get(item.listId)!;
    if (
      list.kind !== "todo" ||
      item.completed ||
      !item.dueDate ||
      item.dueDate > today
    )
      continue;
    all++;
    byList.set(list.id, (byList.get(list.id) || 0) + 1);
    if (list.parentId)
      byList.set(list.parentId, (byList.get(list.parentId) || 0) + 1);
  }
  return { all, byList };
}
export function listIsVisible(state: Workspace, listId: string): boolean {
  const list = state.lists.find((x) => x.id === listId);
  if (!list || list.archivedAt) return false;
  if (
    list.projectId &&
    !state.projects.some((x) => x.id === list.projectId && !x.archivedAt)
  )
    return false;
  return !list.parentId || listIsVisible(state, list.parentId);
}
export function itemIsVisible(state: Workspace, itemId: string): boolean {
  const visited = new Set<string>();
  let item = state.items.find((x) => x.id === itemId);
  while (item) {
    if (
      visited.has(item.id) ||
      item.archivedAt ||
      !listIsVisible(state, item.listId)
    )
      return false;
    visited.add(item.id);
    if (!item.parentId) return true;
    item = state.items.find((x) => x.id === item!.parentId);
  }
  return false;
}
export const visibleItems = (state: Workspace) =>
  state.items.filter((x) => itemIsVisible(state, x.id));

// Include ancestry and stable ID so identically named lists remain distinguishable.
export function listDestinationLabel(
  state: Pick<Workspace, "lists" | "projects">,
  id: string,
): string {
  const list = state.lists.find((x) => x.id === id);
  if (!list) return id;
  const parent = state.lists.find((x) => x.id === list.parentId);
  const project = state.projects.find((x) => x.id === list.projectId);
  return (
    [
      list.kind === "shopping" ? "Shopping" : "To Do",
      ...(project ? [project.code + " · " + project.title] : []),
      ...(parent ? [parent.title] : []),
      list.title,
    ].join(" / ") +
    " [" +
    list.id +
    "]"
  );
}
