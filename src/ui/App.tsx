import { SectionTabs } from "./components/SectionTabs";
import { Collapse } from "./components/Collapse";
import { ListSections } from "./components/ListSections";
import { usePullRefresh } from "./lib/use-pull-refresh";
import { Notes } from "./components/Notes";
import {
  useCallback,
  useEffect,
  useState,
  useRef,
  useMemo,
  type FormEvent,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Archive,
  ChevronRight,
  Folder,
  LayoutList,
  Plus,
  ShoppingBag,
  SlidersHorizontal,
  X,
  UserRound,
  Upload,
  Download,
  Undo2,
  Redo2,
  NotebookPen,
} from "lucide-react";
import {
  type Workspace,
  type Entity,
  type BaseRecord,
  type Operation,
  type Item,
  type List,
} from "../domain/contracts";
import {
  emptyWorkspace,
  sydneyToday,
  dueCounts,
  listIsVisible,
  visibleItems,
} from "../domain/selectors";
import { DraftQueue } from "./lib/drafts";
import { flushSync } from "react-dom";
import { InlineTask } from "./components/InlineTask";
import { ColourPicker, ColourTrigger } from "./components/ColourPicker";
import { colourClass, colourStyle } from "./lib/colours";
import { TaskTree } from "./components/TaskTree";
import { Button } from "./components/ui/button";
import { ImportDialog } from "./import/ImportDialog";
import { Dialog } from "./components/ui/dialog";
type Editor = {
  entity: Entity;
  record?: BaseRecord;
  defaults?: Record<string, unknown>;
};
const sort = <T extends BaseRecord>(rows: T[]) =>
  [...rows].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
const newId = () => crypto.randomUUID();
const labels = {
  home: "Today",
  todo: "To Do",
  projects: "Projects",
  shopping: "Shopping",
  notes: "Notes",
};
function route(): "home" | "todo" | "projects" | "shopping" | "notes" {
  if (location.pathname.startsWith("/notes")) return "notes";
  return location.pathname.startsWith("/projects")
    ? "projects"
    : location.pathname.startsWith("/shopping")
      ? "shopping"
      : location.pathname.startsWith("/todo")
        ? "todo"
        : "home";
}
export function App() {
  const queue = useRef<DraftQueue | null>(null);
  const pushing = useRef(false);
  const activity = useRef(0);
  const idleBlocked = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [noteEditing, setNoteEditing] = useState(false);
  const [notesSection, setNotesSection] = useState<string | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [controls, setControls] = useState(false);
  const [colourTarget, setColourTarget] = useState<{
    entity: "lists" | "projects";
    id: string;
  } | null>(null);
  const [textSize, setTextSize] = useState(() => {
    try {
      const saved = localStorage.getItem("cf-text-size");
      return saved === "compact" || saved === "large" ? saved : "comfortable";
    } catch {
      return "comfortable";
    }
  });
  useEffect(() => {
    document.documentElement.dataset.textSize = textSize;
  }, [textSize]);
  const [inlineTask, setInlineTask] = useState<{
    listId: string;
    parentId: string | null;
    title: string;
  } | null>(null);
  const inlineInput = useRef<HTMLInputElement>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [autoPush, setAutoPush] = useState(
    () => sessionStorage.getItem("cf-auto-push") !== "off",
  );
  const [floatingOpen, setFloatingOpen] = useState(() => {
    try {
      return localStorage.getItem("cf-floating-open") !== "off";
    } catch {
      return true;
    }
  });
  const loadSequence = useRef(0);
  const [today, setToday] = useState(() => sydneyToday());
  useEffect(() => {
    const timer = setInterval(() => setToday(sydneyToday()), 1000);
    return () => clearInterval(timer);
  }, []);
  const [view, setView] = useState(route);
  const dock = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = dock.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      document.documentElement.style.setProperty(
        "--dock-height",
        `${element.getBoundingClientRect().height}px`,
      );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [view]);

  const [state, setState] = useState<Workspace>(emptyWorkspace);
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState("all");
  const [projectId, setProjectId] = useState<string | null>(
    () => location.pathname.split("/")[2] || null,
  );
  const [passkeyMode, setPasskeyMode] = useState(false);
  useEffect(() => {
    fetch("/api/v1/auth/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) =>
        setPasskeyMode(
          typeof data === "object" &&
            data !== null &&
            "mode" in data &&
            data.mode === "passkey",
        ),
      )
      .catch(() => {});
  }, []);
  const [importOpen, setImportOpen] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [quick, setQuick] = useState("");
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [archive, setArchive] = useState(false);
  const [filter, setFilter] = useState("all");
  const persist = useCallback(() => {
    const current = queue.current;
    setDirty(Boolean(current?.dirty));
    setCanUndo(Boolean(current?.canUndo));
    setCanRedo(Boolean(current?.canRedo));
    try {
      if (current && (current.dirty || current.canRedo))
        sessionStorage.setItem("cf-draft-v1", current.serialize());
      else sessionStorage.removeItem("cf-draft-v1");
    } catch {
      setError(
        "Tab storage is unavailable. Keep this tab open until changes are pushed.",
      );
    }
  }, [setError]);
  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    try {
      const response = await fetch("/api/v1/workspace", { redirect: "manual" });
      if (sequence !== loadSequence.current) return;
      if (
        response.status === 401 ||
        response.status === 403 ||
        response.type === "opaqueredirect"
      ) {
        setExpired(true);
        setError("Session expired. Your unsaved draft is still here.");
        return;
      }
      if (!response.ok) throw Error("Connection unavailable. Try again.");
      const data = (await response.json()) as Workspace;
      if (sequence !== loadSequence.current) return;
      if (!queue.current) {
        try {
          const stored = sessionStorage.getItem("cf-draft-v1");
          queue.current = stored
            ? DraftQueue.restore(stored)
            : new DraftQueue(data);
        } catch {
          queue.current = new DraftQueue(data);
        }
      }
      if (!queue.current.dirty && !queue.current.canRedo && !pushing.current)
        queue.current = new DraftQueue(data);
      setState(queue.current.state);
      setDirty(queue.current.dirty);
      setCanUndo(queue.current.canUndo);
      setCanRedo(queue.current.canRedo);
      setLoaded(true);
      setExpired(false);
      setError("");
    } catch {
      if (sequence === loadSequence.current)
        setError("Connection unavailable. Your unsaved draft is still here.");
    }
  }, [setError]);
  useEffect(() => {
    try {
      const stored = sessionStorage.getItem("cf-draft-v1");
      if (stored) {
        queue.current = DraftQueue.restore(stored);
        setState(queue.current.state);
        setDirty(queue.current.dirty);
        setCanUndo(queue.current.canUndo);
        setCanRedo(queue.current.canRedo);
        setLoaded(true);
      }
    } catch {
      setError(
        "The saved tab draft could not be opened. Keep a copy of tab storage before resetting it.",
      );
    }
    void load();
    const refresh = () => {
      if (
        document.visibilityState === "visible" &&
        !queue.current?.dirty &&
        !pushing.current
      )
        void load();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);
  useEffect(() => {
    const update = () => {
      setView(route());
      setSelected("all");
      setProjectId(location.pathname.split("/")[2] || null);
      setArchive(false);
    };
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  useEffect(() => {
    const element = document.createElement("link");
    element.rel = "manifest";
    element.crossOrigin = "use-credentials";
    element.href = `/manifests/${view}.webmanifest`;
    document.head.appendChild(element);
    document.title = `${labels[view]} · Controlfreak`;
    return () => {
      element.parentNode?.removeChild(element);
    };
  }, [view]);
  const navigate = (next: typeof view) => {
    history.pushState({}, "", next === "home" ? "/" : `/${next}`);
    setView(next);
    setSelected("all");
    setArchive(false);
    setFilter("all");
  };
  const pushChanges = useCallback(async () => {
    if (pushing.current || !queue.current?.dirty) return false;
    pushing.current = true;
    setBusy(true);
    setError("");
    ++loadSequence.current;
    try {
      while (queue.current.dirty) {
        const batch = queue.current.next()!;
        persist(); // Record the exact request before attempting it.
        const response = await fetch("/api/v1/batches", {
          method: "POST",
          redirect: "manual",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": batch.key,
          },
          body: JSON.stringify({ version: 1, operations: batch.operations }),
        });
        if (
          response.status === 401 ||
          response.status === 403 ||
          response.type === "opaqueredirect"
        ) {
          setExpired(true);
          throw Error(
            "Session expired. Your changes are kept in this tab. Sign in again, then push.",
          );
        }
        if (!response.ok) {
          const failure = (await response.json()) as { code: string };
          throw Error(
            failure.code === "REVISION_CONFLICT"
              ? "Changes conflict with an update elsewhere. Your draft is kept. Export it in Controls before discarding it to load the latest version."
              : `Could not push: ${failure.code.replaceAll("_", " ").toLowerCase()}. Your changes are kept.`,
          );
        }
        queue.current.acknowledge();
        persist();
      }
      idleBlocked.current = false;
      return true;
    } catch (failure) {
      idleBlocked.current = true;
      setError(
        failure instanceof Error && !(failure instanceof TypeError)
          ? failure.message
          : "Connection unavailable. Your changes are kept. Try Push changes again.",
      );
      return false;
    } finally {
      pushing.current = false;
      setBusy(false);
      if (!queue.current?.dirty) await load();
    }
  }, [load, persist]);
  const refreshWorkspace = useCallback(async () => {
    if (pushing.current) return;
    if (queue.current?.dirty) {
      await pushChanges();
      return;
    }
    await load();
  }, [load, pushChanges]);
  const {
    distance: pullDistance,
    refreshing,
    ready: pullReady,
  } = usePullRefresh(
    refreshWorkspace,
    Boolean(
      editor || importOpen || colourTarget || noteEditing || busy || !loaded,
    ),
  );
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "r" &&
        !event.shiftKey
      ) {
        event.preventDefault();
        void refreshWorkspace();
      }
    };
    const leaving = () => {
      if (queue.current?.dirty)
        sessionStorage.setItem("cf-refresh-push", "yes");
    };
    window.addEventListener("keydown", key);
    window.addEventListener("pagehide", leaving);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("pagehide", leaving);
    };
  }, [refreshWorkspace]);
  useEffect(() => {
    if (!loaded || sessionStorage.getItem("cf-refresh-push") !== "yes") return;
    sessionStorage.removeItem("cf-refresh-push");
    if (queue.current?.dirty) void pushChanges();
  }, [loaded, pushChanges]);
  useEffect(() => {
    const active = () => {
      activity.current = Date.now();
    };
    active();
    const warn = (event: BeforeUnloadEvent) => {
      if (queue.current?.dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("pointerdown", active);
    window.addEventListener("keydown", active);
    window.addEventListener("input", active);
    window.addEventListener("scroll", active, true);
    window.addEventListener("beforeunload", warn);
    const timer = setInterval(() => {
      if (
        autoPush &&
        !idleBlocked.current &&
        !editor &&
        !importOpen &&
        !colourTarget &&
        !noteEditing &&
        Date.now() - activity.current >= 90000 &&
        queue.current?.dirty
      )
        void pushChanges();
    }, 5000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pointerdown", active);
      window.removeEventListener("keydown", active);
      window.removeEventListener("input", active);
      window.removeEventListener("scroll", active, true);
      window.removeEventListener("beforeunload", warn);
    };
  }, [autoPush, editor, importOpen, colourTarget, noteEditing, pushChanges]);
  const mutate = useCallback(
    async (operations: Operation[]): Promise<boolean> => {
      if (!queue.current) return false;
      try {
        queue.current.stage(operations);
        setState(queue.current.state);
        ++loadSequence.current;
        setError("");
        activity.current = Date.now();
        persist();
        return true;
      } catch (failure) {
        setError(
          `Could not edit: ${failure instanceof Error ? failure.message.replaceAll("_", " ").toLowerCase() : "invalid change"}.`,
        );
        return false;
      }
    },
    [persist, setError],
  );
  const change = (
    entity: Entity,
    record: BaseRecord,
    data: Record<string, unknown>,
  ) =>
    mutate([
      {
        op: `${entity}.update`,
        id: record.id,
        expectedRevision: record.revision,
        data,
      },
    ]);
  async function completeItem(item: Item) {
    await change("items", item, { completed: !item.completed });
  }
  const archiveRecord = async (
    entity: Entity,
    record: BaseRecord,
    restore = false,
  ) => {
    const ok = await mutate([
      {
        op: `${entity}.${restore ? "restore" : "archive"}`,
        id: record.id,
        expectedRevision: record.revision,
      },
    ]);
    if (ok) setEditor(null);
  };
  const reorder = async (
    entity: Entity,
    record: BaseRecord,
    direction: number,
    rows: BaseRecord[],
  ) => {
    const ordered = sort(rows);
    const index = ordered.findIndex((x) => x.id === record.id);
    const target = index + direction;
    if (target < 0 || target >= ordered.length) return;
    const neighbor = ordered[target];
    await mutate([
      {
        op: `${entity}.update`,
        id: record.id,
        expectedRevision: record.revision,
        data: { position: neighbor.position },
      },
      {
        op: `${entity}.update`,
        id: neighbor.id,
        expectedRevision: neighbor.revision,
        data: { position: record.position },
      },
    ]);
  };
  const kind = view === "shopping" ? "shopping" : "todo";
  const activeLists = sort(
    state.lists.filter((x) => x.kind === kind && listIsVisible(state, x.id)),
  );
  const activeProjects = sort(state.projects.filter((x) => !x.archivedAt));
  const project =
    activeProjects.find((x) => x.id === projectId) || activeProjects[0];
  const actualSelected = activeLists.find((x) => x.id === selected);
  const currentItems = sort(
    visibleItems(state).filter((item) => {
      const list = state.lists.find((x) => x.id === item.listId)!;
      if (list.kind !== kind) return false;
      if (view === "projects") return list.projectId === project?.id;
      if (selected === "all") return true;
      return item.listId === selected || list.parentId === selected;
    }),
  );
  const counts = useMemo(() => dueCounts(state, today), [state, today]);
  const attentionItems = visibleItems(state).filter(
    (item) =>
      !item.completed &&
      (item.urgent || (item.dueDate && item.dueDate <= today)),
  );
  const projectDue = (id: string) =>
    attentionItems.filter(
      (item) =>
        state.lists.find((list) => list.id === item.listId)?.projectId === id,
    ).length;
  const listAttention = (list: List) =>
    attentionItems.filter((item) => {
      let source = state.lists.find((entry) => entry.id === item.listId);
      const visited = new Set<string>();
      while (source && !visited.has(source.id)) {
        if (source.id === list.id) return true;
        visited.add(source.id);
        source = state.lists.find((entry) => entry.id === source!.parentId);
      }
      return false;
    }).length;
  const segmentAttention = (segment: "todo" | "shopping") =>
    attentionItems.filter(
      (item) =>
        state.lists.find((list) => list.id === item.listId)?.kind === segment,
    ).length;
  const dueCount = (list?: List) =>
    list ? counts.byList.get(list.id) || 0 : counts.all;
  const overviewItems = useMemo(() => {
    const items = visibleItems(state);
    const byId = new Map(items.map((item) => [item.id, item]));
    const due = new Set(
      items
        .filter(
          (item) =>
            !item.completed &&
            (item.urgent || (item.dueDate && item.dueDate <= today)),
        )
        .map((item) => item.id),
    );
    return items.filter((item) => {
      if (item.completed) return false;
      let current: Item | undefined = item;
      while (current) {
        if (due.has(current.id)) return true;
        current = current.parentId ? byId.get(current.parentId) : undefined;
      }
      return false;
    });
  }, [state, today]);
  const destination = actualSelected || activeLists.find((x) => !x.parentId);
  async function addQuick(event: FormEvent) {
    event.preventDefault();
    if (!quick.trim()) return;
    if (!destination) {
      setEditor({ entity: "lists", defaults: { kind } });
      return;
    }
    const titles = quick
      .split(",")
      .map((title) => title.trim())
      .filter(Boolean);
    if (!titles.length) return;
    const ok = await mutate(
      titles.map((title, index) => ({
        op: "items.create",
        id: newId(),
        data: {
          title,
          listId: destination.id,
          position: state.items.length + index,
        },
      })),
    );
    if (ok) setQuick("");
  }
  const addToList = (list: List, parentId: string | null = null) => {
    flushSync(() => {
      setInlineTask({ listId: list.id, parentId, title: "" });
      setFilter("all");
    });
    inlineInput.current?.focus();
    inlineInput.current?.scrollIntoView({ block: "nearest" });
  };
  const inlineEntry = (listId?: string) =>
    inlineTask && inlineTask.listId === listId ? (
      <InlineTask
        title={inlineTask.title}
        inputRef={inlineInput}
        parentTitle={
          state.items.find((item) => item.id === inlineTask.parentId)?.title
        }
        onChange={(title) =>
          setInlineTask((current) => (current ? { ...current, title } : null))
        }
        onCancel={() => setInlineTask(null)}
        onSave={async (event) => {
          event.preventDefault();
          if (!inlineTask.title.trim()) return;
          if (
            await mutate(
              inlineTask.title
                .split(",")
                .map((title) => title.trim())
                .filter(Boolean)
                .map((title, index): Operation => ({
                  op: "items.create",
                  id: newId(),
                  data: {
                    title,
                    listId: inlineTask.listId,
                    parentId: inlineTask.parentId,
                    position: state.items.length + index,
                  },
                })),
            )
          ) {
            setInlineTask((current) =>
              current ? { ...current, title: "" } : null,
            );
            inlineInput.current?.focus();
          }
        }}
      />
    ) : null;
  const taskTree = (items: Item[], listId?: string, badges = false) => (
    <>
      {!badges &&
        inlineEntry(
          listId ??
            (inlineTask &&
            (items.some((item) => item.listId === inlineTask.listId) ||
              (view === "projects" &&
                activeLists.some(
                  (list) =>
                    list.id === inlineTask.listId &&
                    list.projectId === project?.id,
                )))
              ? inlineTask.listId
              : undefined),
        )}
      <TaskTree
        items={items}
        lists={state.lists}
        today={today}
        sourceItems={state.items}
        showListBadges={badges}
        onListNavigate={(id) => {
          setSelected(id);
          setFilter("all");
        }}
        onEdit={(item) => setEditor({ entity: "items", record: item })}
        onComplete={(item) => void completeItem(item)}
        onDelete={(item) => archiveRecord("items", item)}
        onDrop={async (source, target, mode) => {
          if (source.listId !== target.listId) {
            setError(
              "Drag within a list. Use the task card to move to another list.",
            );
            return;
          }
          const parentId = mode === "nest" ? target.id : target.parentId;
          if (
            parentId === source.id ||
            (parentId && isDescendant(state.items, parentId, source.id))
          ) {
            setError("A task cannot be nested inside its own subtasks.");
            return;
          }
          const siblings = sort(
            state.items.filter(
              (x) =>
                x.listId === source.listId &&
                x.parentId === parentId &&
                x.id !== source.id &&
                !x.archivedAt,
            ),
          );
          const index =
            mode === "nest"
              ? siblings.length
              : siblings.findIndex((x) => x.id === target.id) +
                (mode === "after" ? 1 : 0);
          siblings.splice(Math.max(0, index), 0, source);
          await mutate(
            siblings.map((item, position) => ({
              op: "items.update",
              id: item.id,
              expectedRevision: item.revision,
              data: {
                position,
                ...(item.id === source.id ? { parentId } : {}),
              },
            })),
          );
        }}
      />
    </>
  );
  const selectedLists = actualSelected
    ? activeLists.filter(
        (x) =>
          x.parentId === (actualSelected.parentId || actualSelected.id) &&
          x.showAsTab !== false,
      )
    : [];
  const matchesDate = (item: Item) =>
    filter === "all" ||
    (filter === "timed" ? Boolean(item.dueDate) : !item.dueDate);
  const looseListIds = new Set(
    activeLists
      .filter(
        (list) =>
          list.showAsTab === false ||
          activeLists.some(
            (parent) =>
              parent.id === list.parentId && parent.showAsTab === false,
          ),
      )
      .map((list) => list.id),
  );
  const priorityItems = currentItems.filter(
    (item) =>
      !item.completed && matchesDate(item) && (item.urgent || item.dueDate),
  );
  const looseItems = currentItems.filter(
    (item) =>
      !item.completed &&
      matchesDate(item) &&
      !item.urgent &&
      !item.dueDate &&
      looseListIds.has(item.listId),
  );
  const colourRecord = colourTarget
    ? state[colourTarget.entity].find((row) => row.id === colourTarget.id)
    : undefined;
  return (
    <div className={`shell ${view === "home" ? "home-shell" : ""}`}>
      {(pullDistance > 0 || refreshing) && (
        <div className="pull-refresh" role="status">
          {refreshing
            ? "Pushing & refreshing…"
            : pullReady
              ? "Release to refresh"
              : "Pull halfway to refresh"}
        </div>
      )}
      <header className="brand">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            navigate("home");
          }}
        >
          controlfreak
        </a>
        <div className="header-controls">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Undo"
            disabled={busy || !canUndo}
            onClick={() => {
              queue.current?.undo();
              setState(queue.current!.state);
              persist();
            }}
          >
            <Undo2 size={17} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Redo"
            disabled={busy || !canRedo}
            onClick={() => {
              queue.current?.redo();
              setState(queue.current!.state);
              persist();
            }}
          >
            <Redo2 size={17} />
          </Button>
          <Button
            className={`push-changes ${dirty ? "dirty" : ""}`}
            aria-label={busy ? "Pushing changes" : "Push changes"}
            aria-busy={busy}
            disabled={!dirty || busy || expired}
            onClick={() => void pushChanges()}
          >
            <Upload size={16} />
            {busy ? "Pushing" : "Push"}
          </Button>
          <div className="account">
            <Button
              variant="ghost"
              size="icon"
              aria-label="User menu"
              aria-expanded={accountOpen}
              onClick={() => setAccountOpen(!accountOpen)}
            >
              <UserRound size={21} />
            </Button>
            {accountOpen && (
              <div className="account-menu">
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    setAccountOpen(false);
                    void refreshWorkspace();
                  }}
                >
                  Refresh
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setControls(true);
                    setAccountOpen(false);
                  }}
                >
                  Controls
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setConfirmLogout(true);
                    setAccountOpen(false);
                  }}
                >
                  Sign out
                </Button>
              </div>
            )}
          </div>
        </div>
      </header>
      {importOpen && (
        <ImportDialog
          lists={state.lists.filter((x) => listIsVisible(state, x.id))}
          projects={state.projects}
          initialDestination={actualSelected?.id}
          onClose={() => setImportOpen(false)}
          onChanged={load}
        />
      )}
      <main>
        <div
          className={`page-heading ${colourClass(view === "projects" ? project?.color : actualSelected?.color)}`}
          style={colourStyle(
            view === "projects"
              ? project?.color
              : view === "todo" || view === "shopping"
                ? actualSelected?.color
                : null,
          )}
        >
          <h1>
            {view === "projects"
              ? project?.title || labels[view]
              : view === "notes" && notesSection !== null
                ? notesSection
                : (view === "todo" || view === "shopping") && actualSelected
                  ? actualSelected.title
                  : labels[view]}
          </h1>
          <div className="page-actions">
            {(view === "todo" || view === "shopping") && actualSelected && (
              <>
                <ColourTrigger
                  title={actualSelected.title}
                  value={actualSelected.color}
                  onClick={() =>
                    setColourTarget({ entity: "lists", id: actualSelected.id })
                  }
                />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Add item to ${actualSelected.title}`}
                  onClick={() => addToList(actualSelected)}
                >
                  <Plus size={18} />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Edit list ${actualSelected.title}`}
                  onClick={() =>
                    setEditor({ entity: "lists", record: actualSelected })
                  }
                >
                  <SlidersHorizontal size={18} />
                </Button>
              </>
            )}
            {view === "projects" && project && (
              <>
                <ColourTrigger
                  title={project.title}
                  value={project.color}
                  onClick={() =>
                    setColourTarget({ entity: "projects", id: project.id })
                  }
                />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Edit project"
                  onClick={() =>
                    setEditor({ entity: "projects", record: project })
                  }
                >
                  <SlidersHorizontal size={18} />
                </Button>
              </>
            )}
          </div>
        </div>
        {error && !editor && (
          <div role="alert" className="error">
            {error}
            <Button variant="outline" onClick={() => void load()}>
              Retry connection
            </Button>
            {expired && (
              <a href={location.pathname} target="_blank" rel="noreferrer">
                Sign in again <ArrowUpRight size={14} />
              </a>
            )}
          </div>
        )}
        {!loaded ? (
          <div className="empty">
            <p>{error ? "Sign in to load your private lists." : "Loading…"}</p>
          </div>
        ) : (
          <>
            {archive ? (
              <section className="archive">
                <div className="section-label">
                  <h2>Archive</h2>
                </div>
                {(
                  ["projects", "lists", "items", "chats", "notes"] as Entity[]
                ).flatMap((entity) =>
                  state[entity]
                    .filter((row) => row.archivedAt)
                    .map((row) => (
                      <div className="archive-row" key={row.id}>
                        <div>
                          <strong>{row.title}</strong>
                          <small>{entity}</small>
                        </div>
                        <Button
                          variant="outline"
                          aria-label={`Restore ${row.title}`}
                          onClick={() => void archiveRecord(entity, row, true)}
                        >
                          Restore
                        </Button>
                      </div>
                    )),
                )}
                {![
                  ...state.projects,
                  ...state.lists,
                  ...state.items,
                  ...state.chats,
                  ...(state.notes ?? []),
                ].some((x) => x.archivedAt) && (
                  <div className="empty">
                    <Archive size={28} />
                    <h3>Archive is empty.</h3>
                    <p>Archived items appear here.</p>
                  </div>
                )}
                <p className="helper">
                  Archived lists and projects hide their contents. Restore the
                  parent to bring them back.
                </p>
              </section>
            ) : view === "notes" ? (
              <Notes
                notes={state.notes ?? []}
                section={notesSection}
                onSectionChange={setNotesSection}
                onChange={mutate}
                onEditingChange={setNoteEditing}
              />
            ) : view === "home" ? (
              <section className="daily-overview">
                <p className="overview-date">
                  {new Intl.DateTimeFormat("en-AU", {
                    timeZone: "Australia/Sydney",
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  }).format(new Date())}
                </p>
                <div className="overview-summary">
                  <strong>{dueCount()}</strong>
                  <span>tasks due today or overdue</span>
                </div>
                <div className="overview-links">
                  {(["todo", "projects", "shopping"] as const).map((next) => (
                    <button key={next} onClick={() => navigate(next)}>
                      {labels[next]}
                      <ArrowUpRight size={18} />
                    </button>
                  ))}
                </div>
                <div className="section-label">
                  <h2>Today & urgent</h2>
                </div>
                {taskTree(overviewItems)}
                {!visibleItems(state).some(
                  (item) =>
                    !item.completed &&
                    (item.urgent || (item.dueDate && item.dueDate <= today)),
                ) && <p className="group-empty">No tasks due.</p>}
              </section>
            ) : view === "projects" ? (
              <>
                <SectionTabs>
                  <div className="tabs" aria-label="Projects">
                    {activeProjects.map((p) => (
                      <button
                        key={p.id}
                        className={`${p.id === project?.id ? "active" : ""} ${colourClass(p.color)}`}
                        style={colourStyle(p.color)}
                        onClick={() => {
                          setProjectId(p.id);
                          history.replaceState({}, "", `/projects/${p.id}`);
                        }}
                      >
                        {p.activity && <span className="activity-dot" />}
                        {p.code}
                        <span>{p.title}</span>
                        {projectDue(p.id) > 0 && (
                          <span className="tab-count">{projectDue(p.id)}</span>
                        )}
                      </button>
                    ))}
                    <Button
                      variant="ghost"
                      onClick={() => setEditor({ entity: "projects" })}
                    >
                      <Plus size={16} />
                      New project
                    </Button>
                  </div>
                </SectionTabs>
                {project ? (
                  <section>
                    <p className="project-goal">
                      {project.goal || "Give this project a clear goal."}
                    </p>
                    <dl className="metadata">
                      <div>
                        <dt>STACK</dt>
                        <dd>{project.stack || "Not set"}</dd>
                      </div>
                      {(
                        [
                          ["Repository", "repo"],
                          ["Deployment", "deployment"],
                          ["Canonical handoff", "handoff"],
                        ] as const
                      ).map(([label, key]) => (
                        <div key={key}>
                          <dt>{label.toUpperCase()}</dt>
                          <dd>
                            {project[key] ? (
                              <a
                                href={project[key]}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {label}
                                <ArrowUpRight size={15} />
                              </a>
                            ) : (
                              "Not set"
                            )}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    <div className="project-tools">
                      <Button
                        variant="outline"
                        onClick={() =>
                          void change("projects", project, {
                            activity: !project.activity,
                          })
                        }
                      >
                        {project.activity && <span className="activity-dot" />}
                        {project.activity ? "Clear update flag" : "Flag update"}
                      </Button>
                      <Button
                        variant="ghost"
                        aria-label="Move project left"
                        onClick={() =>
                          void reorder("projects", project, -1, activeProjects)
                        }
                      >
                        <ArrowUp size={16} />
                      </Button>
                      <Button
                        variant="ghost"
                        aria-label="Move project right"
                        onClick={() =>
                          void reorder("projects", project, 1, activeProjects)
                        }
                      >
                        <ArrowDown size={16} />
                      </Button>
                    </div>
                    <div className="section-label">
                      <h3>Conversations</h3>
                      <Button
                        variant="ghost"
                        onClick={() =>
                          setEditor({
                            entity: "chats",
                            defaults: { projectId: project.id },
                          })
                        }
                      >
                        <Plus size={16} />
                        Link chat
                      </Button>
                    </div>
                    {sort(
                      state.chats.filter(
                        (x) => x.projectId === project.id && !x.archivedAt,
                      ),
                    ).map((chat) => (
                      <div className="chat-row" key={chat.id}>
                        <a href={chat.url} target="_blank" rel="noreferrer">
                          {chat.title}
                          <ArrowUpRight size={16} />
                        </a>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Edit ${chat.title}`}
                          onClick={() =>
                            setEditor({ entity: "chats", record: chat })
                          }
                        >
                          <SlidersHorizontal size={16} />
                        </Button>
                      </div>
                    ))}
                    <p className="helper">
                      Private chats open with their usual sign-in.
                    </p>
                    <div className="section-label">
                      <h3>Task lists</h3>
                      <Button
                        variant="ghost"
                        onClick={() =>
                          setEditor({
                            entity: "lists",
                            defaults: { kind: "todo", projectId: project.id },
                          })
                        }
                      >
                        <Plus size={16} />
                        New project list
                      </Button>
                    </div>
                    {activeLists
                      .filter((x) => x.projectId === project.id)
                      .map((list) => (
                        <button
                          className="project-list"
                          key={list.id}
                          onClick={() => {
                            navigate("todo");
                            setSelected(list.id);
                          }}
                        >
                          <span>
                            {list.parentId ? "↳ " : ""}
                            {list.title}
                          </span>
                          <span>
                            {listAttention(list)}
                            <ChevronRight size={16} />
                          </span>
                        </button>
                      ))}
                    <div className="section-label">
                      <h3>Open tasks</h3>
                      <div className="section-actions">
                        <span>
                          {currentItems.filter((x) => !x.completed).length}
                        </span>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Add project task"
                          onClick={() => {
                            const list = activeLists.find(
                              (entry) =>
                                entry.projectId === project.id &&
                                !entry.parentId,
                            );
                            if (list) addToList(list);
                            else
                              setEditor({
                                entity: "lists",
                                defaults: {
                                  kind: "todo",
                                  projectId: project.id,
                                },
                              });
                          }}
                        >
                          <Plus size={18} />
                        </Button>
                      </div>
                    </div>
                    {taskTree(currentItems)}
                  </section>
                ) : (
                  <div className="empty">
                    <Folder size={32} />
                    <h3>A place for the bigger things.</h3>
                    <p>
                      Add your first project, then keep its links and tasks
                      together.
                    </p>
                  </div>
                )}
              </>
            ) : (
              <>
                <SectionTabs>
                  <div className="tabs" aria-label="Lists">
                    <button
                      className={selected === "all" ? "active" : ""}
                      onClick={() => setSelected("all")}
                    >
                      {view === "todo" ? "All tasks" : "All shopping"}
                      <span className="tab-count">
                        {segmentAttention(kind)}
                      </span>
                    </button>
                    {activeLists
                      .filter((x) => !x.parentId && x.showAsTab !== false)
                      .map((list) => (
                        <button
                          key={list.id}
                          className={`${selected === list.id || actualSelected?.parentId === list.id ? "active" : ""} ${colourClass(list.color)}`}
                          style={colourStyle(list.color)}
                          onClick={() => setSelected(list.id)}
                        >
                          {list.title}
                          {listAttention(list) > 0 && (
                            <span className="tab-count">
                              {listAttention(list)}
                            </span>
                          )}
                        </button>
                      ))}
                    <Button
                      variant="ghost"
                      onClick={() =>
                        setEditor({ entity: "lists", defaults: { kind } })
                      }
                    >
                      <Plus size={16} />
                      New list
                    </Button>
                  </div>
                </SectionTabs>
                {actualSelected && !actualSelected.parentId && (
                  <div className="list-tools">
                    <Button
                      variant="ghost"
                      onClick={() =>
                        setEditor({
                          entity: "lists",
                          defaults: {
                            kind,
                            parentId: actualSelected.id,
                            projectId: actualSelected.projectId,
                          },
                        })
                      }
                    >
                      <Plus size={16} />
                      New sublist
                    </Button>
                  </div>
                )}
                {selectedLists.length > 0 && (
                  <SectionTabs>
                    <div className="sublists">
                      {selectedLists.map((list) => (
                        <button
                          key={list.id}
                          className={`${selected === list.id ? "active" : ""} ${colourClass(list.color)}`}
                          style={colourStyle(list.color)}
                          onClick={() => setSelected(list.id)}
                        >
                          ↳ {list.title}
                          {listAttention(list) > 0 && (
                            <span className="tab-count">
                              {listAttention(list)}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </SectionTabs>
                )}
                {selected === "all" && (
                  <form className="quick-entry" onSubmit={addQuick}>
                    <Plus size={21} />
                    <input
                      aria-label="New item"
                      placeholder={
                        view === "shopping"
                          ? "Add something to buy…"
                          : "What needs doing?"
                      }
                      value={quick}
                      onChange={(e) => setQuick(e.target.value)}
                      maxLength={2000}
                    />
                    <Button
                      size="icon"
                      aria-label="Add item"
                      disabled={!quick.trim()}
                    >
                      <ArrowUpRight size={20} />
                    </Button>
                  </form>
                )}
                {destination && selected === "all" && (
                  <p className="entry-caption">To {destination.title}</p>
                )}
                {view === "todo" && (
                  <div className="filter" aria-label="Task date filter">
                    {[
                      ["all", "Everything"],
                      ["timed", "Dated"],
                      ["undated", "Undated"],
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        className={filter === value ? "active" : ""}
                        onClick={() => setFilter(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                {activeLists.length === 0 ? (
                  <div className="empty">
                    <LayoutList size={32} />
                    <h3>
                      {activeLists.length ? "No tasks." : "Start with a list."}
                    </h3>
                    <p>
                      {activeLists.length
                        ? "Add an item above."
                        : "Create a list for home, work, or whatever is next."}
                    </p>
                  </div>
                ) : (
                  <>
                    {selected === "all" && view === "todo" && (
                      <>
                        <section className="floating-tasks">
                          <button
                            className="overview-toggle"
                            aria-expanded={floatingOpen}
                            onClick={() => {
                              setFloatingOpen(!floatingOpen);
                              try {
                                localStorage.setItem(
                                  "cf-floating-open",
                                  floatingOpen ? "off" : "on",
                                );
                              } catch {
                                /* Optional preference. */
                              }
                            }}
                          >
                            <ChevronRight
                              size={16}
                              className={floatingOpen ? "expanded" : ""}
                            />
                            Priority & loose tasks
                          </button>
                          <Collapse open={floatingOpen}>
                            <>
                              {priorityItems.length > 0 && (
                                <>
                                  <h2 className="overview-label">
                                    Urgent & dated
                                  </h2>
                                  {taskTree(priorityItems, undefined, true)}
                                </>
                              )}
                              {looseItems.length > 0 && (
                                <>
                                  <h2 className="overview-label">
                                    Loose tasks
                                  </h2>
                                  {taskTree(looseItems, undefined, true)}
                                </>
                              )}
                              {!priorityItems.length && !looseItems.length && (
                                <p className="group-empty">
                                  No priority or loose tasks.
                                </p>
                              )}
                            </>
                          </Collapse>
                        </section>
                      </>
                    )}
                    <ListSections
                      lists={activeLists}
                      selected={selected}
                      scope={view}
                      count={(list) =>
                        currentItems.filter(
                          (item) => item.listId === list.id && !item.completed,
                        ).length
                      }
                      onAdd={addToList}
                      onNavigate={(list) => {
                        setSelected(list.id);
                        setFilter("all");
                      }}
                      onColour={(list) =>
                        setColourTarget({ entity: "lists", id: list.id })
                      }
                      onMove={(source, target, after) => {
                        const siblings = activeLists.filter(
                          (list) =>
                            list.parentId === source.parentId &&
                            list.id !== source.id,
                        );
                        const index = siblings.findIndex(
                          (list) => list.id === target.id,
                        );
                        if (index < 0) return;
                        siblings.splice(index + (after ? 1 : 0), 0, source);
                        void mutate(
                          siblings.flatMap((list, position): Operation[] =>
                            list.position === position
                              ? []
                              : [
                                  {
                                    op: "lists.update",
                                    id: list.id,
                                    expectedRevision: list.revision,
                                    data: { position },
                                  },
                                ],
                          ),
                        );
                      }}
                      renderItems={(list) => {
                        const items = currentItems.filter(
                          (item) =>
                            item.listId === list.id &&
                            matchesDate(item) &&
                            !(
                              selected === "all" &&
                              view === "todo" &&
                              !item.completed &&
                              (item.urgent ||
                                item.dueDate ||
                                looseListIds.has(item.listId))
                            ),
                        );
                        return (
                          <>
                            {taskTree(items, list.id)}
                            {!items.length &&
                              inlineTask?.listId !== list.id && (
                                <p className="group-empty">No items.</p>
                              )}
                          </>
                        );
                      }}
                    />
                  </>
                )}
              </>
            )}
            <footer className="page-footer">
              <Button
                variant="ghost"
                aria-label={archive ? "Back to active" : "Archive"}
                onClick={() => setArchive(!archive)}
              >
                {archive ? <X size={16} /> : <Archive size={16} />}
                {archive ? "Back to active" : "Archive"}
              </Button>
              {view !== "notes" && (
                <Button
                  variant="ghost"
                  disabled={busy || expired}
                  onClick={async () => {
                    if (queue.current?.dirty && !(await pushChanges())) return;
                    setImportOpen(true);
                  }}
                  aria-label="Import list"
                >
                  Import
                </Button>
              )}
              <Button variant="ghost" onClick={() => downloadWorkspace(state)}>
                {" "}
                <Download size={16} /> Backup
              </Button>
            </footer>
          </>
        )}
      </main>
      {view !== "home" && (
        <div className="navigation-dock" ref={dock}>
          <div id="section-tabs" />
          <nav className="bottom-nav" aria-label="Main navigation">
            {(
              [
                ["todo", LayoutList],
                ["projects", Folder],
                ["shopping", ShoppingBag],
                ["notes", NotebookPen],
              ] as const
            ).map(([next, Icon]) => (
              <a
                href={`/${next}`}
                key={next}
                aria-current={view === next ? "page" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(next);
                }}
              >
                <Icon size={20} />
                <span>{labels[next]}</span>
                {(() => {
                  const count = attentionItems.filter((item) => {
                    const list = state.lists.find(
                      (list) => list.id === item.listId,
                    );
                    return next === "projects"
                      ? Boolean(list?.projectId)
                      : next === "todo"
                        ? list?.kind === "todo"
                        : next === "shopping"
                          ? list?.kind === "shopping"
                          : false;
                  }).length;
                  return count > 0 ? (
                    <b aria-label={`${count} tasks need attention`}>{count}</b>
                  ) : null;
                })()}
              </a>
            ))}
          </nav>
        </div>
      )}
      {colourTarget && colourRecord && (
        <ColourPicker
          title={colourRecord.title}
          value={colourRecord.color}
          onClose={() => setColourTarget(null)}
          onSelect={(colour) => {
            void change(colourTarget.entity, colourRecord, {
              color: colour,
            }).then((saved) => {
              if (saved) setColourTarget(null);
            });
          }}
        />
      )}
      {controls && (
        <Dialog title="Controls" onClose={() => setControls(false)}>
          <div className="editor-form">
            <label>
              Text size
              <select
                aria-label="Text size"
                value={textSize}
                onChange={(event) => {
                  const value = event.target.value;
                  setTextSize(value);
                  try {
                    localStorage.setItem("cf-text-size", value);
                  } catch {
                    /* Keep the current preference even if device storage is unavailable. */
                  }
                }}
              >
                <option value="compact">Compact</option>
                <option value="comfortable">Comfortable</option>
                <option value="large">Large</option>
              </select>
            </label>
            <label className="confirm">
              <input
                type="checkbox"
                checked={autoPush}
                onChange={(e) => {
                  setAutoPush(e.target.checked);
                  sessionStorage.setItem(
                    "cf-auto-push",
                    e.target.checked ? "on" : "off",
                  );
                }}
              />
              Auto-push after 90 seconds idle
            </label>
            <p className="helper">
              Edits appear immediately. Changes stay in this tab until pushed.
              Idle saving runs while the app is open.
            </p>
            <Button variant="outline" onClick={() => downloadWorkspace(state)}>
              Export workspace & draft
            </Button>
            {dirty && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      "Discard all unpushed changes and load the saved workspace? Export a backup first if needed.",
                    )
                  ) {
                    sessionStorage.removeItem("cf-draft-v1");
                    queue.current = null;
                    setDirty(false);
                    idleBlocked.current = false;
                    void load();
                    setControls(false);
                  }
                }}
              >
                Discard local changes
              </Button>
            )}
          </div>
        </Dialog>
      )}
      {confirmLogout && (
        <Dialog
          title="Sign out?"
          onClose={() => {
            if (!busy) setConfirmLogout(false);
          }}
        >
          <p className="helper">
            {dirty
              ? "Push your changes before signing out, or cancel to keep editing."
              : "Confirm to sign out of Controlfreak."}
          </p>
          <div className="dialog-actions">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setConfirmLogout(false)}
            >
              Cancel
            </Button>
            <Button
              disabled={busy}
              onClick={async () => {
                if (dirty && !(await pushChanges())) return;
                setBusy(true);
                try {
                  const response = await fetch("/api/v1/auth/logout", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: "{}",
                  });
                  if (
                    !response.ok &&
                    !(response.status === 404 && !passkeyMode)
                  )
                    throw Error("Could not sign out. Try again.");
                  sessionStorage.removeItem("cf-draft-v1");
                  location.assign(
                    response.ok
                      ? "/auth?returnTo=" +
                          encodeURIComponent(location.pathname)
                      : "/cdn-cgi/access/logout",
                  );
                } catch {
                  setConfirmLogout(false);
                  setError(
                    "Could not sign out. Check your connection and try again.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {dirty ? "Push & sign out" : "Confirm sign out"}
            </Button>
          </div>
        </Dialog>
      )}
      {editor && (
        <EditorForm
          key={
            editor.record?.id ||
            `${editor.entity}-${JSON.stringify(editor.defaults)}`
          }
          editor={editor}
          state={state}
          expired={expired}
          error={error}
          onClose={() => setEditor(null)}
          onSave={async (data, creationId, subtasks) => {
            const record = editor.record;
            const id = record?.id || creationId;
            const operation: Operation = record
              ? {
                  op: `${editor.entity}.update`,
                  id,
                  expectedRevision: record.revision,
                  data,
                }
              : {
                  op: `${editor.entity}.create`,
                  id,
                  data: { ...data, position: state[editor.entity].length },
                };
            if (
              await mutate([
                operation,
                ...subtasks.map((child, index): Operation => ({
                  op: "items.create",
                  id: child.id,
                  data: {
                    title: child.title,
                    listId: data.listId,
                    parentId: id,
                    position: state.items.length + index,
                  },
                })),
              ])
            ) {
              if (editor.entity === "lists") setSelected(id);
              if (editor.entity === "projects") {
                setProjectId(id);
                history.replaceState({}, "", `/projects/${id}`);
              }
              setEditor(null);
              return true;
            }
            return false;
          }}
          onArchive={() =>
            editor.record && void archiveRecord(editor.entity, editor.record)
          }
          onRetry={() => void load()}
        />
      )}
    </div>
  );
}
function EditorForm({
  editor,
  state,
  expired,
  error,
  onClose,
  onSave,
  onArchive,
  onRetry,
}: {
  editor: Editor;
  state: Workspace;
  expired: boolean;
  error: string;
  onClose: () => void;
  onSave: (
    data: Record<string, unknown>,
    creationId: string,
    subtasks: { id: string; title: string }[],
  ) => Promise<boolean>;
  onArchive: () => void;
  onRetry: () => void;
}) {
  const [creationId] = useState(newId);
  const [subtasks, setSubtasks] = useState<{ id: string; title: string }[]>([]);
  const existing = editor.record as unknown as
    Record<string, unknown> | undefined;
  const [draft, setDraft] = useState<Record<string, unknown>>(() => ({
    ...editor.defaults,
    ...existing,
  }));
  const set = (key: string, value: unknown) =>
    setDraft((old) => ({ ...old, [key]: value }));
  const field = (key: string, label: string, type = "text") => (
    <label key={key}>
      {label}
      <input
        type={type}
        placeholder={
          key === "title" && editor.entity === "items"
            ? "Task title"
            : undefined
        }
        value={String(draft[key] ?? "")}
        maxLength={
          ["repo", "handoff", "deployment", "url"].includes(key)
            ? 2048
            : key === "goal"
              ? 2000
              : key === "stack"
                ? 1000
                : 200
        }
        onChange={(e) => set(key, e.target.value)}
        required={["title", "code", "url"].includes(key)}
      />
    </label>
  );
  const listItem = editor.record as Item | undefined;
  const itemKind = state.lists.find(
    (x) => x.id === (draft.listId || listItem?.listId),
  )?.kind;
  const currentList = editor.record as List | undefined;
  const suggested =
    editor.entity === "chats"
      ? state.projects.find(
          (x) => x.code === String(draft.title || "").split("_")[0],
        )
      : undefined;
  function submit(e: FormEvent) {
    e.preventDefault();
    const data: Record<string, unknown> = { title: draft.title };
    if (editor.entity === "projects")
      for (const key of [
        "code",
        "goal",
        "stack",
        "repo",
        "deployment",
        "handoff",
        "activity",
      ]) {
        if (draft[key] !== undefined) data[key] = draft[key];
      }
    if (editor.entity === "lists") {
      data.kind = draft.kind || "todo";
      data.showAsTab = draft.showAsTab !== false;
      data.parentId = draft.parentId || null;
      data.projectId = draft.projectId || null;
    }
    if (editor.entity === "items") {
      data.listId = draft.listId;
      data.dueDate = draft.dueDate || null;
      data.quantity = draft.quantity || "";
      data.description = draft.description || "";
      data.urgent = draft.urgent === true;
      data.parentId = draft.parentId || null;
    }
    if (editor.entity === "chats") {
      data.projectId = draft.projectId;
      data.url = draft.url;
      data.confirmed = draft.confirmed === true;
    }
    void onSave(
      data,
      creationId,
      subtasks.flatMap((child) =>
        child.title
          .split(",")
          .map((title, index) => ({
            id: index === 0 ? child.id : newId(),
            title: title.trim(),
          }))
          .filter((child) => child.title),
      ),
    );
  }
  return (
    <Dialog
      hideTitle={editor.entity === "items"}
      title={`${editor.record && editor.entity === "items" ? "Task details" : editor.record ? "Edit" : "New"} ${editor.entity === "items" ? "item" : editor.entity === "chats" ? "chat link" : editor.entity === "lists" ? "list" : "project"}`}
      onClose={onClose}
    >
      <form onSubmit={submit} className="editor-form">
        <div className={editor.entity === "items" ? "card-title" : ""}>
          {field("title", "Name")}
        </div>
        {editor.entity === "projects" && (
          <>
            {field("code", "Code")}
            {field("goal", "Goal")}
            {field("stack", "Stack")}
            {field("repo", "Repository", "url")}
            {field("deployment", "Deployment", "url")}
            {field("handoff", "Canonical handoff", "url")}
          </>
        )}
        {editor.entity === "lists" && (
          <>
            <label className="check-field">
              <input
                type="checkbox"
                checked={draft.showAsTab !== false}
                onChange={(e) => set("showAsTab", e.target.checked)}
              />
              Show as a list tab
            </label>
            <label>
              Parent list
              <select
                value={String(draft.parentId || "")}
                disabled={state.lists.some(
                  (x) => x.parentId === currentList?.id,
                )}
                onChange={(e) => {
                  const parent = state.lists.find(
                    (x) => x.id === e.target.value,
                  );
                  setDraft((old) => ({
                    ...old,
                    parentId: e.target.value || null,
                    projectId: parent?.projectId || null,
                  }));
                }}
              >
                <option value="">Top-level list</option>
                {state.lists
                  .filter(
                    (x) =>
                      !x.parentId &&
                      x.id !== currentList?.id &&
                      x.kind === (draft.kind || "todo") &&
                      listIsVisible(state, x.id),
                  )
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.title}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Project
              <select
                value={String(draft.projectId || "")}
                disabled={Boolean(draft.parentId)}
                onChange={(e) => set("projectId", e.target.value || null)}
              >
                <option value="">No project</option>
                {state.projects
                  .filter((x) => !x.archivedAt)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.code} · {x.title}
                    </option>
                  ))}
              </select>
            </label>
          </>
        )}
        {editor.entity === "items" && (
          <>
            <label>
              Move to list
              <select
                value={String(draft.listId || "")}
                disabled={state.items.some(
                  (item) => item.parentId === editor.record?.id,
                )}
                onChange={(e) => {
                  set("listId", e.target.value);
                  set("parentId", null);
                }}
                required
              >
                {state.lists
                  .filter(
                    (x) => listIsVisible(state, x.id) && x.kind === itemKind,
                  )
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.parentId ? "↳ " : ""}
                      {x.title}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Description
              <textarea
                aria-label="Description"
                value={String(draft.description || "")}
                maxLength={2000}
                rows={3}
                onChange={(e) => set("description", e.target.value)}
              />
            </label>
            <div className="card-settings">
              {itemKind === "todo"
                ? field("dueDate", "Due date", "date")
                : field("quantity", "Quantity")}
              <label className="confirm">
                <input
                  type="checkbox"
                  checked={draft.urgent === true}
                  onChange={(e) => set("urgent", e.target.checked)}
                />
                Urgent
              </label>
            </div>
            <label>
              Parent task
              <select
                value={String(draft.parentId || "")}
                onChange={(e) => set("parentId", e.target.value || null)}
              >
                <option value="">None — top-level task</option>
                {state.items
                  .filter(
                    (item) =>
                      item.listId === draft.listId &&
                      item.id !== editor.record?.id &&
                      !item.archivedAt &&
                      !isDescendant(state.items, item.id, editor.record?.id),
                  )
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
              </select>
            </label>
            {(editor.record || editor.entity === "items") && (
              <div className="subtask-editor">
                <div className="section-label">
                  <h3>Subtasks</h3>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={subtasks.length >= 24}
                    onClick={() =>
                      setSubtasks((old) => [...old, { id: newId(), title: "" }])
                    }
                  >
                    <Plus size={16} />
                    Add subtask
                  </Button>
                </div>
                {state.items
                  .filter(
                    (item) =>
                      item.parentId === editor.record?.id && !item.archivedAt,
                  )
                  .map((item) => (
                    <p key={item.id}>
                      {item.completed ? "✓" : "○"} {item.title}
                    </p>
                  ))}
                {subtasks.map((child, index) => (
                  <div className="subtask-draft" key={child.id}>
                    <input
                      autoFocus
                      aria-label={`Subtask ${index + 1}`}
                      placeholder="Subtask name"
                      maxLength={200}
                      value={child.title}
                      onChange={(e) =>
                        setSubtasks((old) =>
                          old.map((row) =>
                            row.id === child.id
                              ? { ...row, title: e.target.value }
                              : row,
                          ),
                        )
                      }
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      aria-label={`Remove subtask ${index + 1}`}
                      onClick={() =>
                        setSubtasks((old) =>
                          old.filter((row) => row.id !== child.id),
                        )
                      }
                    >
                      <X size={16} />
                    </Button>
                  </div>
                ))}
                <p className="helper">
                  Drag handles reorder tasks; drop in a row’s centre to nest.
                </p>
              </div>
            )}
          </>
        )}
        {editor.entity === "chats" && (
          <>
            {field("url", "Conversation URL", "url")}
            <label>
              Project
              <select
                required
                value={String(draft.projectId || "")}
                onChange={(e) => {
                  set("projectId", e.target.value);
                  set("confirmed", false);
                }}
              >
                {state.projects
                  .filter((x) => !x.archivedAt)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.code} · {x.title}
                    </option>
                  ))}
              </select>
            </label>
            {suggested && (
              <p className="helper">
                Title suggests {suggested.code}. Choose the project above and
                confirm it.
              </p>
            )}
            <label className="confirm">
              <input
                type="checkbox"
                required
                checked={draft.confirmed === true}
                onChange={(e) => set("confirmed", e.target.checked)}
              />
              Confirm project selection
            </label>
          </>
        )}
        {error && (
          <div role="alert" className="error">
            {error}
            {expired && (
              <a href={location.pathname} target="_blank" rel="noreferrer">
                Sign in again <ArrowUpRight size={14} />
              </a>
            )}
            {expired && (
              <Button type="button" variant="outline" onClick={onRetry}>
                Retry connection
              </Button>
            )}
          </div>
        )}
        <div className="dialog-actions">
          {editor.record && (
            <Button type="button" variant="ghost" onClick={onArchive}>
              <Archive size={16} />
              Archive
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Save</Button>
        </div>
      </form>
    </Dialog>
  );
}

function isDescendant(items: Item[], id: string, ancestor?: string): boolean {
  const seen = new Set<string>();
  let current = items.find((item) => item.id === id);
  while (current?.parentId && !seen.has(current.id)) {
    if (current.parentId === ancestor) return true;
    seen.add(current.id);
    current = items.find((item) => item.id === current!.parentId);
  }
  return false;
}
function downloadWorkspace(state: Workspace) {
  const blob = new Blob([JSON.stringify(state, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `controlfreak-${sydneyToday()}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
