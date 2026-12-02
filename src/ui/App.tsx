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
  Check,
  ChevronRight,
  Folder,
  LayoutList,
  Plus,
  ShoppingBag,
  SlidersHorizontal,
  X,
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
  groupDueDate,
  sydneyToday,
  dueCounts,
  listIsVisible,
  visibleItems,
} from "../domain/selectors";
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
const labels = { todo: "To Do", projects: "Projects", shopping: "Shopping" };
function route(): "todo" | "projects" | "shopping" {
  return location.pathname.startsWith("/projects")
    ? "projects"
    : location.pathname.startsWith("/shopping")
      ? "shopping"
      : "todo";
}
export function App() {
  const pending = useRef<{
    signature: string;
    key: string;
    operations: Operation[];
  } | null>(null);
  const loadSequence = useRef(0);
  const [today, setToday] = useState(() => sydneyToday());
  useEffect(() => {
    const timer = setInterval(() => setToday(sydneyToday()), 1000);
    return () => clearInterval(timer);
  }, []);
  const [quickId, setQuickId] = useState(newId);
  const [view, setView] = useState(route);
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
      setState((current) =>
        data.revision >= current.revision ? data : current,
      );
      setLoaded(true);
      setExpired(false);
      setError("");
    } catch {
      if (sequence === loadSequence.current)
        setError("Connection unavailable. Your unsaved draft is still here.");
    }
  }, []);
  useEffect(() => {
    void load();
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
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
    history.pushState({}, "", `/${next}`);
    setView(next);
    setSelected("all");
    setArchive(false);
    setFilter("all");
  };
  async function mutate(operations: Operation[]): Promise<boolean> {
    if (busy || expired) return false;
    setBusy(true);
    setError("");
    ++loadSequence.current;
    // Position is presentation metadata; preserve the original body/key on retries
    // even when a focus refresh has observed the committed creation.
    const signature = JSON.stringify(
      operations.map((op) =>
        op.op.endsWith(".create") && "data" in op
          ? { ...op, data: { ...op.data, position: undefined } }
          : op,
      ),
    );
    if (pending.current?.signature !== signature)
      pending.current = {
        signature,
        key: newId(),
        operations: structuredClone(operations),
      };
    try {
      const response = await fetch("/api/v1/batches", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": pending.current.key,
        },
        body: JSON.stringify({
          version: 1,
          operations: pending.current.operations,
        }),
        redirect: "manual",
      });
      if (
        response.status === 401 ||
        response.status === 403 ||
        response.type === "opaqueredirect"
      ) {
        setExpired(true);
        setError("Session expired. Your unsaved draft is still here.");
        return false;
      }
      if (!response.ok) {
        const failure = (await response.json()) as { code: string };
        if (failure.code === "REVISION_CONFLICT") {
          await load();
          setError(
            "This item changed elsewhere. Close this form and reopen it to use the latest version.",
          );
        } else
          setError(
            `Could not save: ${failure.code.replaceAll("_", " ").toLowerCase()}.`,
          );
        return false;
      }
      pending.current = null;
      await load();
      return true;
    } catch {
      setError("Connection unavailable. Your unsaved draft is still here.");
      return false;
    } finally {
      setBusy(false);
    }
  }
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
  const dueCount = (list?: List) =>
    list ? counts.byList.get(list.id) || 0 : counts.all;
  const destination = actualSelected || activeLists.find((x) => !x.parentId);
  async function addQuick(event: FormEvent) {
    event.preventDefault();
    if (!quick.trim()) return;
    if (!destination) {
      setEditor({ entity: "lists", defaults: { kind } });
      return;
    }
    const ok = await mutate([
      {
        op: "items.create",
        id: quickId,
        data: {
          title: quick.trim(),
          listId: destination.id,
          position: state.items.length,
        },
      },
    ]);
    if (ok) {
      setQuick("");
      setQuickId(newId());
    }
  }
  const itemRow = (item: Item, siblings: Item[] = currentItems) => {
    const list = state.lists.find((x) => x.id === item.listId)!;
    return (
      <div
        className={`item-row ${item.completed ? "is-complete" : ""}`}
        key={item.id}
      >
        <label className="check-target">
          <input
            type="checkbox"
            aria-label={`Complete ${item.title}`}
            checked={item.completed}
            disabled={busy || expired}
            onChange={() => void completeItem(item)}
          />
          <span className="checkbox-face">
            <Check size={15} />
          </span>
        </label>
        <button
          className="item-title"
          onClick={() => setEditor({ entity: "items", record: item })}
          aria-label={`Edit ${item.title}`}
        >
          <span>{item.title}</span>
          <small>
            {view === "shopping" ? item.quantity || "No quantity" : list.title}
            {item.dueDate &&
              ` · ${item.dueDate.slice(8)}.${item.dueDate.slice(5, 7)}`}
          </small>
        </button>
        <div className="row-order">
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Move ${item.title} up`}
            disabled={busy || expired || siblings[0]?.id === item.id}
            onClick={() => void reorder("items", item, -1, siblings)}
          >
            <ArrowUp size={14} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Move ${item.title} down`}
            disabled={busy || expired || siblings.at(-1)?.id === item.id}
            onClick={() => void reorder("items", item, 1, siblings)}
          >
            <ArrowDown size={14} />
          </Button>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Move ${item.title}`}
          onClick={() => setEditor({ entity: "items", record: item })}
        >
          <ArrowUpRight size={17} />
        </Button>
      </div>
    );
  };
  const selectedLists = actualSelected
    ? activeLists.filter((x) => x.parentId === actualSelected.id)
    : [];
  return (
    <div className="shell">
      <header className="brand">
        <a
          href="/todo"
          onClick={(e) => {
            e.preventDefault();
            navigate("todo");
          }}
        >
          <span className="brand-mark">
            <span />
            <span />
            <span />
          </span>
          controlfreak<span className="brand-dot">.</span>
        </a>
        <span className="private-tag">
          <span /> PRIVATE SPACE
        </span>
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
        {passkeyMode && (
          <Button
            variant="outline"
            onClick={async () => {
              const r = await fetch("/api/v1/auth/logout", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: "{}",
              });
              if (r.ok)
                location.assign(
                  "/auth?returnTo=" + encodeURIComponent(location.pathname),
                );
              else setError("Could not sign out. Try again.");
            }}
          >
            Sign out
          </Button>
        )}
        <div className="page-heading">
          <div>
            <p className="eyebrow">A LITTLE ORDER, EVERY DAY</p>
            <h1>
              {labels[view]}
              <span className="heading-dot" aria-hidden="true">
                .
              </span>
            </h1>
          </div>
          <span className="edition">
            {new Intl.DateTimeFormat("en-AU", {
              timeZone: "Australia/Sydney",
              day: "2-digit",
              month: "short",
            })
              .format(new Date())
              .toUpperCase()}
            <br />
            SYDNEY
          </span>
        </div>
        {loaded && (
          <Button
            variant="outline"
            onClick={() => setImportOpen(true)}
            disabled={busy || expired}
          >
            Import list
          </Button>
        )}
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
            <p>
              {error
                ? "Sign in to load your private lists."
                : "Opening your space…"}
            </p>
          </div>
        ) : (
          <>
            <div className="section-toolbar">
              <p>
                {view === "todo"
                  ? "Make room for what matters."
                  : view === "shopping"
                    ? "Less remembering. More getting."
                    : "Keep the bigger picture close."}
              </p>
              <Button
                variant="ghost"
                aria-label={archive ? "Back to active" : "Archive"}
                onClick={() => setArchive(!archive)}
              >
                {archive ? <X size={17} /> : <Archive size={17} />}
                <span>{archive ? "Back to active" : "Archive"}</span>
              </Button>
            </div>
            {archive ? (
              <section className="archive">
                <div className="section-label">
                  <h2>Archive</h2>
                  <span>RESTORE ANYTIME</span>
                </div>
                {(["projects", "lists", "items", "chats"] as Entity[]).flatMap(
                  (entity) =>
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
                            disabled={busy || expired}
                            aria-label={`Restore ${row.title}`}
                            onClick={() =>
                              void archiveRecord(entity, row, true)
                            }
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
                ].some((x) => x.archivedAt) && (
                  <div className="empty">
                    <Archive size={28} />
                    <h3>Nothing tucked away.</h3>
                    <p>Archived items will wait for you here.</p>
                  </div>
                )}
                <p className="helper">
                  Archived lists and projects hide their contents. Restore the
                  parent to bring them back.
                </p>
              </section>
            ) : view === "projects" ? (
              <>
                <div className="tabs" aria-label="Projects">
                  {activeProjects.map((p) => (
                    <button
                      key={p.id}
                      className={p.id === project?.id ? "active" : ""}
                      onClick={() => {
                        setProjectId(p.id);
                        history.replaceState({}, "", `/projects/${p.id}`);
                      }}
                    >
                      {p.activity && <span className="activity-dot" />}
                      {p.code}
                      <span>{p.title}</span>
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
                {project ? (
                  <section>
                    <div className="project-header">
                      <div>
                        <p className="eyebrow">
                          {project.code} / PROJECT NOTES
                        </p>
                        <h2>{project.title}</h2>
                      </div>
                      <Button
                        variant="outline"
                        onClick={() =>
                          setEditor({ entity: "projects", record: project })
                        }
                      >
                        <SlidersHorizontal size={16} />
                        Edit project
                      </Button>
                    </div>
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
                        disabled={busy || expired}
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
                        disabled={busy || expired}
                        aria-label="Move project left"
                        onClick={() =>
                          void reorder("projects", project, -1, activeProjects)
                        }
                      >
                        <ArrowUp size={16} />
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={busy || expired}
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
                            {dueCount(list)}
                            <ChevronRight size={16} />
                          </span>
                        </button>
                      ))}
                    <div className="section-label">
                      <h3>Open tasks</h3>
                      <span>
                        {currentItems.filter((x) => !x.completed).length}
                      </span>
                    </div>
                    {currentItems.map((item) => itemRow(item))}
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
                <div className="tabs" aria-label="Lists">
                  <button
                    className={selected === "all" ? "active" : ""}
                    onClick={() => setSelected("all")}
                  >
                    {view === "todo" ? "All tasks" : "All shopping"}
                    <span className="tab-count">
                      {view === "todo"
                        ? dueCount()
                        : currentItems.filter((x) => !x.completed).length}
                    </span>
                  </button>
                  {activeLists
                    .filter((x) => !x.parentId)
                    .map((list) => (
                      <button
                        key={list.id}
                        className={
                          selected === list.id ||
                          actualSelected?.parentId === list.id
                            ? "active"
                            : ""
                        }
                        onClick={() => setSelected(list.id)}
                      >
                        {list.title}
                        {view === "todo" && (
                          <span className="tab-count">{dueCount(list)}</span>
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
                {actualSelected && (
                  <div className="list-tools">
                    <strong>{actualSelected.title}</strong>
                    <div>
                      <Button
                        variant="ghost"
                        aria-label="Edit list"
                        onClick={() =>
                          setEditor({ entity: "lists", record: actualSelected })
                        }
                      >
                        <SlidersHorizontal size={16} />
                      </Button>
                      {!actualSelected.parentId && (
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
                      )}
                      <Button
                        variant="ghost"
                        aria-label="Move list left"
                        disabled={busy || expired}
                        onClick={() =>
                          void reorder(
                            "lists",
                            actualSelected,
                            -1,
                            activeLists.filter(
                              (x) => x.parentId === actualSelected.parentId,
                            ),
                          )
                        }
                      >
                        <ArrowUp size={16} />
                      </Button>
                      <Button
                        variant="ghost"
                        aria-label="Move list right"
                        disabled={busy || expired}
                        onClick={() =>
                          void reorder(
                            "lists",
                            actualSelected,
                            1,
                            activeLists.filter(
                              (x) => x.parentId === actualSelected.parentId,
                            ),
                          )
                        }
                      >
                        <ArrowDown size={16} />
                      </Button>
                    </div>
                  </div>
                )}
                {selectedLists.length > 0 && (
                  <div className="sublists">
                    {selectedLists.map((list) => (
                      <button
                        key={list.id}
                        onClick={() => setSelected(list.id)}
                      >
                        ↳ {list.title}
                        <span>{dueCount(list)}</span>
                      </button>
                    ))}
                  </div>
                )}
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
                    maxLength={200}
                    disabled={busy || expired}
                  />
                  <Button
                    size="icon"
                    aria-label="Add item"
                    disabled={busy || expired || !quick.trim()}
                  >
                    <ArrowUpRight size={20} />
                  </Button>
                </form>
                <div className="entry-caption">
                  {destination
                    ? `ADDING TO ${destination.title.toUpperCase()}`
                    : "CREATE A LIST TO GET STARTED"}
                  <span>ENTER ↵</span>
                </div>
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
                {currentItems.length === 0 ? (
                  <div className="empty">
                    <LayoutList size={32} />
                    <h3>
                      {activeLists.length
                        ? "A little breathing room."
                        : "Start with a list."}
                    </h3>
                    <p>
                      {activeLists.length
                        ? "Add something above. One thing at a time."
                        : "Create a list for home, work, or whatever is next."}
                    </p>
                  </div>
                ) : view === "shopping" ? (
                  <section>
                    <div className="section-label">
                      <h2>On the list</h2>
                      <span>
                        {currentItems.filter((x) => !x.completed).length} LEFT
                      </span>
                    </div>
                    {currentItems.map((item) => itemRow(item))}
                  </section>
                ) : (
                  ["Overdue", "Today", "Upcoming", "Unscheduled"]
                    .filter(
                      (group) =>
                        filter === "all" ||
                        (filter === "undated"
                          ? group === "Unscheduled"
                          : group !== "Unscheduled"),
                    )
                    .map((group) => {
                      const items = currentItems.filter(
                        (x) => groupDueDate(x.dueDate, today) === group,
                      );
                      return (
                        <section key={group} className="task-section">
                          <div className="section-label">
                            <h2>
                              <span
                                className={`section-bullet ${group === "Overdue" ? "overdue" : ""}`}
                              />
                              {group}
                            </h2>
                            <span>
                              {String(
                                items.filter((x) => !x.completed).length,
                              ).padStart(2, "0")}
                            </span>
                          </div>
                          {items.length ? (
                            items.map((item) => itemRow(item, items))
                          ) : (
                            <p className="group-empty">
                              {group === "Today"
                                ? "Nothing due. Enjoy the space."
                                : "All clear."}
                            </p>
                          )}
                        </section>
                      );
                    })
                )}
              </>
            )}
            <footer className="page-footer">
              <span>ONE THING AT A TIME.</span>
              <span>CF / 01</span>
            </footer>
          </>
        )}
      </main>
      <nav className="bottom-nav" aria-label="Main navigation">
        {(
          [
            ["todo", LayoutList],
            ["projects", Folder],
            ["shopping", ShoppingBag],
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
            {next === "todo" && dueCount() > 0 && <b>{dueCount()}</b>}
          </a>
        ))}
      </nav>
      {editor && (
        <EditorForm
          editor={editor}
          state={state}
          busy={busy}
          expired={expired}
          error={error}
          onClose={() => setEditor(null)}
          onSave={async (data, creationId) => {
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
            if (await mutate([operation])) {
              if (editor.entity === "lists") setSelected(id);
              if (editor.entity === "projects") {
                setProjectId(id);
                history.replaceState({}, "", `/projects/${id}`);
              }
              setEditor(null);
            }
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
  busy,
  expired,
  error,
  onClose,
  onSave,
  onArchive,
  onRetry,
}: {
  editor: Editor;
  state: Workspace;
  busy: boolean;
  expired: boolean;
  error: string;
  onClose: () => void;
  onSave: (data: Record<string, unknown>, creationId: string) => Promise<void>;
  onArchive: () => void;
  onRetry: () => void;
}) {
  const [creationId] = useState(newId);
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
      data.parentId = draft.parentId || null;
      data.projectId = draft.projectId || null;
    }
    if (editor.entity === "items") {
      data.listId = draft.listId;
      data.dueDate = draft.dueDate || null;
      data.quantity = draft.quantity || "";
    }
    if (editor.entity === "chats") {
      data.projectId = draft.projectId;
      data.url = draft.url;
      data.confirmed = draft.confirmed === true;
    }
    void onSave(data, creationId);
  }
  return (
    <Dialog
      title={`${editor.record ? "Edit" : "New"} ${editor.entity === "items" ? "item" : editor.entity === "chats" ? "chat link" : editor.entity === "lists" ? "list" : "project"}`}
      onClose={onClose}
    >
      <form onSubmit={submit} className="editor-form">
        {field("title", "Name")}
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
                onChange={(e) => set("listId", e.target.value)}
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
            {itemKind === "todo"
              ? field("dueDate", "Due date", "date")
              : field("quantity", "Quantity")}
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
            <Button
              type="button"
              variant="ghost"
              onClick={onArchive}
              disabled={busy || expired}
            >
              <Archive size={16} />
              Archive
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || expired}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
