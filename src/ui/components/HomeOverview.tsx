import { APP_TIME_ZONE } from "../lib/day";
import { useRef, useState, useEffect, type ReactNode } from "react";
import {
  ArrowUpRight,
  LayoutList,
  Folder,
  ShoppingBag,
  NotebookPen,
  Sparkles,
  Copy,
  Clock3,
} from "lucide-react";
import type { Workspace, Project, List } from "../../domain/contracts";
import { listIsVisible, visibleItems } from "../../domain/selectors";
import { colourClass, colourStyle } from "../lib/colours";
import { latestDailyBrief } from "../lib/daily-brief";
import dotPrompt from "../../../docs/dot-daily-brief-prompt.md?raw";
import { Dialog } from "./ui/dialog";
import { Button } from "./ui/button";
type Segment = "todo" | "projects" | "shopping" | "notes";
export function HomeOverview({
  state,
  today,
  children,
  onNavigate,
  onProject,
  onList,
}: {
  state: Workspace;
  today: string;
  children: ReactNode;
  onNavigate: (segment: Segment) => void;
  onProject: (project: Project) => void;
  onList: (list: List) => void;
}) {
  const [setup, setSetup] = useState(false);
  const [readBrief, setReadBrief] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const promptInput = useRef<HTMLTextAreaElement>(null);
  const items = visibleItems(state).filter((item) => !item.completed);
  const attention = items.filter(
    (item) => item.urgent || (item.dueDate && item.dueDate <= today),
  );
  const projects = state.projects
    .filter((project) => !project.archivedAt)
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  const lists = state.lists
    .filter((list) => listIsVisible(state, list.id))
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  const notes = (state.notes ?? []).filter((note) => !note.archivedAt);
  const brief = latestDailyBrief(notes);
  const [, setBriefBoundary] = useState(0);
  const generatedAt = brief?.generatedAt;
  const previous = brief?.previous;
  useEffect(() => {
    if (generatedAt === undefined || previous) return;
    const timer = setTimeout(
      () => setBriefBoundary((value) => value + 1),
      Math.max(0, generatedAt + 18 * 60 * 60_000 + 1 - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [generatedAt, previous]);
  const projectItems = (id: string) =>
    items.filter(
      (item) => lists.find((list) => list.id === item.listId)?.projectId === id,
    );
  const shortcuts = [
    {
      id: "todo",
      title: "To Do",
      Icon: LayoutList,
      color: "#bfdbfe",
      open: items.filter(
        (item) =>
          lists.find((list) => list.id === item.listId)?.kind === "todo",
      ).length,
      detail: "open tasks",
      notice: attention.filter(
        (item) =>
          lists.find((list) => list.id === item.listId)?.kind === "todo",
      ).length,
    },
    {
      id: "projects",
      title: "Projects",
      Icon: Folder,
      color: "#ddd6fe",
      open: projects.length,
      detail: "projects",
      notice: projects.filter(
        (project) =>
          project.activity ||
          attention.some(
            (item) =>
              lists.find((list) => list.id === item.listId)?.projectId ===
              project.id,
          ),
      ).length,
    },
    {
      id: "shopping",
      title: "Shopping",
      Icon: ShoppingBag,
      color: "#bbf7d0",
      open: items.filter(
        (item) =>
          lists.find((list) => list.id === item.listId)?.kind === "shopping",
      ).length,
      detail: "items to buy",
      notice: attention.filter(
        (item) =>
          lists.find((list) => list.id === item.listId)?.kind === "shopping",
      ).length,
    },
    {
      id: "notes",
      title: "Notes",
      Icon: NotebookPen,
      color: "#fed7aa",
      open: notes.filter(
        (note) => !["cf-brief-morning", "cf-brief-evening"].includes(note.id),
      ).length,
      detail: "saved notes",
      notice: 0,
    },
  ] as const;
  return (
    <section className="daily-overview home-overview">
      <section className="ai-brief" aria-label="AI task overview">
        <div className="brief-heading">
          <h2>
            <Sparkles size={18} />
            Task brief
          </h2>
          <Button
            variant="ghost"
            onClick={() => {
              setCopyStatus("");
              setSetup(true);
            }}
          >
            Brief setup
          </Button>
        </div>
        {brief ? (
          <>
            <div className="brief-meta">
              <span className="home-badge">
                {brief.previous ? "Previous" : brief.period}
              </span>
              <time dateTime={new Date(brief.generatedAt).toISOString()}>
                {new Intl.DateTimeFormat("en-AU", {
                  timeZone: APP_TIME_ZONE,
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                }).format(brief.generatedAt)}
              </time>
            </div>
            <p className="brief-excerpt">{brief.note.body}</p>
            <Button variant="ghost" onClick={() => setReadBrief(true)}>
              Read full brief <ArrowUpRight size={16} />
            </Button>
          </>
        ) : (
          <p className="brief-empty">
            Morning and evening task briefs will appear here automatically at
            06:00 and 19:00 (UTC+8).
          </p>
        )}
      </section>
      <div className="home-day">
        <p className="overview-date">
          {new Intl.DateTimeFormat("en-AU", {
            timeZone: APP_TIME_ZONE,
            weekday: "long",
            day: "numeric",
            month: "long",
          }).format(new Date())}
        </p>
        <span className="home-badge">
          <Clock3 size={14} />
          {attention.length} need attention
        </span>
      </div>
      <div className="overview-links home-shortcuts">
        {shortcuts.map(({ id, title, Icon, color, open, detail, notice }) => (
          <button
            key={id}
            aria-label={title}
            className="home-shortcut accented"
            style={colourStyle(color)}
            onClick={() => onNavigate(id)}
          >
            <span className="shortcut-top">
              <Icon size={25} />
              {notice > 0 && (
                <span
                  className="home-badge"
                  aria-label={`${notice} ${id === "projects" ? "projects with updates or tasks" : "tasks need attention"}`}
                >
                  ! {notice}
                </span>
              )}
              <ArrowUpRight size={17} />
            </span>
            <strong>{title}</strong>
            <span className="shortcut-detail">
              {open}{" "}
              {open === 1
                ? {
                    todo: "open task",
                    projects: "project",
                    shopping: "item to buy",
                    notes: "saved note",
                  }[id]
                : detail}
            </span>
          </button>
        ))}
      </div>
      {lists.some((list) => !list.parentId) && (
        <section className="home-list-links" aria-label="Quick lists">
          <h2>Lists</h2>
          <div className="home-chip-row">
            {lists
              .filter((list) => !list.parentId)
              .map((list) => (
                <button
                  key={list.id}
                  className={`home-list-chip ${colourClass(list.color)}`}
                  style={colourStyle(list.color)}
                  onClick={() => onList(list)}
                >
                  {list.kind === "shopping" ? (
                    <ShoppingBag size={16} />
                  ) : (
                    <LayoutList size={16} />
                  )}
                  <span>{list.title}</span>
                  <b>
                    {items.filter((item) => item.listId === list.id).length}
                  </b>
                </button>
              ))}
          </div>
        </section>
      )}
      {projects.length > 0 && (
        <section className="home-project-links" aria-label="Project hubs">
          <h2>Projects</h2>
          <div className="home-chip-row">
            {projects.map((project) => (
              <button
                key={project.id}
                className={`home-project-chip ${colourClass(project.color)}`}
                style={colourStyle(project.color)}
                onClick={() => onProject(project)}
              >
                <span className="home-project-code">
                  <Folder size={16} />
                  {project.code}
                </span>
                <strong>{project.title}</strong>
                <span>
                  {projectItems(project.id).length} open
                  {project.activity ? " · Update" : ""}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      <div className="section-label home-attention-heading">
        <h2>Today & urgent</h2>
        <span className="home-badge">{attention.length}</span>
      </div>
      {children}
      {setup && (
        <Dialog title="Daily brief setup" onClose={() => setSetup(false)}>
          <p className="helper">
            Morning and evening briefs run automatically on your schedule (06:00
            and 19:00 UTC+8). Copy the prompt below if you want to run or
            reconfigure the brief in another assistant.
          </p>
          <textarea
            className="dot-prompt"
            ref={promptInput}
            aria-label="Brief setup prompt"
            readOnly
            value={dotPrompt}
            rows={13}
          />
          <Button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(dotPrompt);
                setCopyStatus("Prompt copied");
              } catch {
                promptInput.current?.focus();
                promptInput.current?.select();
                setCopyStatus("Select the prompt and copy it.");
              }
            }}
          >
            <Copy size={16} />
            Copy prompt
          </Button>
          <p role="status">{copyStatus}</p>
        </Dialog>
      )}
      {readBrief && brief && (
        <Dialog
          title={`${brief.period} task brief`}
          onClose={() => setReadBrief(false)}
        >
          <p className="full-brief">{brief.note.body}</p>
        </Dialog>
      )}
    </section>
  );
}
