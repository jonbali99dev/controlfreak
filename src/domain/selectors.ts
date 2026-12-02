import type { Workspace } from "./contracts";
export const emptyWorkspace = (): Workspace => ({
  revision: 0,
  projects: [],
  lists: [],
  items: [],
  chats: [],
});
export function groupsDates(
  dueDate: string | null,
  instant = new Date().toISOString(),
) {
  if (!dueDate) return "Unscheduled";
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Sydney",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(instant));
  return dueDate < today ? "Overdue" : dueDate === today ? "Today" : "Upcoming";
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
export const visibleItems = (state: Workspace) =>
  state.items.filter((x) => !x.archivedAt && listIsVisible(state, x.listId));
