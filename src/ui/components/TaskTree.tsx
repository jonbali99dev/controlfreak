import { SwipeTask } from "./SwipeTask";
import { useRef, useState, useLayoutEffect } from "react";
import { Check, ChevronRight } from "lucide-react";
import type { Item, List } from "../../domain/contracts";
import { useHoldDrag } from "../lib/use-hold-drag";
import { colourClass, colourStyle } from "../lib/colours";
import { Collapse } from "./Collapse";
type Mode = "before" | "nest" | "after";
type Drag = { source: Item; target: Item; mode: Mode };
export function TaskTree({
  items,
  lists,
  today,
  onEdit,
  onComplete,
  onDrop,
  onDelete,
  showListBadges = false,
  sourceItems = items,
  onListNavigate,
}: {
  sourceItems?: Item[];
  showListBadges?: boolean;
  onListNavigate?: (id: string) => void;
  items: Item[];
  lists: List[];
  today: string;
  onDelete: (item: Item) => Promise<void>;
  onEdit: (item: Item) => void;
  onComplete: (item: Item) => void;
  onDrop: (source: Item, target: Item, mode: Mode) => Promise<void>;
}) {
  const tree = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, DOMRect>());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const motionKey = items
    .map(
      (item) =>
        `${item.id}:${item.parentId}:${item.position}:${item.urgent}:${item.dueDate}`,
    )
    .join("|");
  const previousMotion = useRef(motionKey);
  useLayoutEffect(() => {
    const next = new Map<string, DOMRect>();
    tree.current
      ?.querySelectorAll<HTMLElement>("[data-motion-id]")
      .forEach((row) =>
        row.getAnimations().forEach((animation) => animation.cancel()),
      );
    tree.current
      ?.querySelectorAll<HTMLElement>("[data-motion-id]")
      .forEach((row) => {
        const box = row.getBoundingClientRect();
        const rect = new DOMRect(
          box.left + window.scrollX,
          box.top + window.scrollY,
          box.width,
          box.height,
        );
        next.set(row.dataset.motionId!, rect);
        const previous = positions.current.get(row.dataset.motionId!);
        if (
          previous &&
          previousMotion.current !== motionKey &&
          !matchMedia("(prefers-reduced-motion: reduce)").matches
        ) {
          const x = previous.left - rect.left,
            y = previous.top - rect.top;
          if (x || y)
            row.animate(
              [{ translate: `${x}px ${y}px` }, { translate: "0 0" }],
              { duration: 380, easing: "cubic-bezier(.22, 1, .36, 1)" },
            );
        }
      });
    positions.current = next;
    previousMotion.current = motionKey;
  }, [items, collapsed, motionKey]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const update = (value: Drag | null) => {
    dragRef.current = value;
    setDrag(value);
  };
  const finish = () => {
    const current = dragRef.current;
    tree.current
      ?.querySelectorAll<HTMLElement>("[data-motion-id]")
      .forEach((row) => {
        const box = row.getBoundingClientRect();
        positions.current.set(
          row.dataset.motionId!,
          new DOMRect(
            box.left + window.scrollX,
            box.top + window.scrollY,
            box.width,
            box.height,
          ),
        );
      });
    update(null);
    if (current && current.source.id !== current.target.id)
      void onDrop(current.source, current.target, current.mode);
  };
  const hold = useHoldDrag<Item>({
    start: (item) => {
      tree.current
        ?.querySelectorAll<HTMLElement>("[data-motion-id]")
        .forEach((row) =>
          row.getAnimations().forEach((animation) => animation.cancel()),
        );
      update({ source: item, target: item, mode: "before" });
    },
    move: (item, x, y) => {
      const rows = [
        ...(tree.current?.querySelectorAll<HTMLElement>("[data-task-id]") ||
          []),
      ].filter((row) => row.dataset.taskId !== item.id);
      const nearest = rows
        .map((row) => ({ row, rect: row.getBoundingClientRect() }))
        .sort(
          (a, b) =>
            Math.max(a.rect.top - y, 0, y - a.rect.bottom) -
            Math.max(b.rect.top - y, 0, y - b.rect.bottom),
        )[0];
      if (!nearest) return;
      const target = items.find(
        (task) => task.id === nearest.row.dataset.taskId,
      );
      if (!target || target.listId !== item.listId) return;
      const { rect } = nearest;
      const edge = Math.min(24, rect.height * 0.3);
      // Wide insertion zones; hysteresis keeps hand jitter from flipping intent.
      const old = dragRef.current;
      let mode: Mode =
        y < rect.top + edge
          ? "before"
          : y > rect.bottom - edge
            ? "after"
            : "nest";
      if (old?.target.id === target.id) {
        if (old.mode === "before" && y < rect.top + edge + 7) mode = "before";
        if (old.mode === "after" && y > rect.bottom - edge - 7) mode = "after";
        if (
          old.mode === "nest" &&
          y > rect.top + edge - 7 &&
          y < rect.bottom - edge + 7
        )
          mode = "nest";
      }
      if (old?.target.id !== target.id || old.mode !== mode)
        update({ source: item, target, mode });
    },
    finish,
    cancel: () => update(null),
  });
  const ordered = [...items].sort(
    (a, b) =>
      (showListBadges
        ? Number(b.urgent) - Number(a.urgent) ||
          (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999")
        : 0) ||
      a.position - b.position ||
      a.id.localeCompare(b.id),
  );
  const roots = ordered.filter(
    (item) =>
      !item.parentId || !items.some((parent) => parent.id === item.parentId),
  );
  const visible: Item[] = [];
  const visit = (item: Item) => {
    visible.push(item);
    if (!collapsed.has(item.id))
      ordered.filter((child) => child.parentId === item.id).forEach(visit);
  };
  roots.forEach(visit);
  const render = (item: Item, depth: number): React.ReactNode => {
    const children = ordered.filter((child) => child.parentId === item.id);
    const closed = collapsed.has(item.id);
    const target = drag?.target.id === item.id && drag.source.id !== item.id;
    return (
      <div className="task-node" key={item.id}>
        <div
          data-drop-before={item.id}
          className={`task-drop-gap ${target && drag.mode === "before" ? "active" : ""}`}
          aria-hidden="true"
        />
        <SwipeTask
          id={item.id}
          title={item.title}
          onDelete={() => onDelete(item)}
        >
          <div
            {...hold(item)}
            role="group"
            tabIndex={0}
            aria-label={`Move ${item.title}`}
            aria-roledescription="draggable task"
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget) return;
              if (
                [
                  " ",
                  "Enter",
                  "ArrowUp",
                  "ArrowDown",
                  "ArrowLeft",
                  "ArrowRight",
                  "Escape",
                ].includes(event.key)
              )
                event.preventDefault();
              const current = dragRef.current;
              if (event.key === "Escape") {
                update(null);
                return;
              }
              if (event.key === " " || event.key === "Enter") {
                if (current) finish();
                else update({ source: item, target: item, mode: "before" });
              } else if (current) {
                const index = visible.findIndex(
                  (task) => task.id === current.target.id,
                );
                if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                  const direction = event.key === "ArrowUp" ? -1 : 1;
                  const target = visible[index + direction];
                  if (target)
                    update({
                      ...current,
                      target,
                      mode: direction === 1 ? "after" : "before",
                    });
                } else if (event.key === "ArrowRight")
                  update({ ...current, mode: "nest" });
                else if (event.key === "ArrowLeft")
                  update({ ...current, mode: "before" });
              }
            }}
            data-task-id={item.id}
            className={`item-row ${item.completed ? "is-complete" : ""} ${target ? `drop-${drag.mode}` : ""} ${drag?.source.id === item.id ? "dragging" : ""}`}
            style={{ paddingLeft: Math.min(depth, 5) * 24 }}
          >
            <label className="check-target">
              <input
                type="checkbox"
                aria-label={`Complete ${item.title}`}
                checked={item.completed}
                onChange={() => onComplete(item)}
              />
              <span className="checkbox-face">
                <Check size={14} />
              </span>
            </label>
            <div className="task-copy">
              <div className="task-title-line">
                <button
                  className="item-title"
                  aria-label={`Edit ${item.title}`}
                  onClick={() => onEdit(item)}
                >
                  <span>{item.title}</span>
                </button>
                {showListBadges && (
                  <button
                    className={`list-badge ${colourClass(lists.find((list) => list.id === item.listId)?.color)}`}
                    style={colourStyle(
                      lists.find((list) => list.id === item.listId)?.color,
                    )}
                    aria-label={`Open list ${lists.find((list) => list.id === item.listId)?.title}`}
                    title={[
                      lists.find((list) => list.id === item.listId)?.title,
                      sourceItems.find((parent) => parent.id === item.parentId)
                        ?.title,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    onClick={() => onListNavigate?.(item.listId)}
                  >
                    {item.parentId ? "↳ " : ""}
                    {lists.find((list) => list.id === item.listId)?.title}
                    {item.parentId
                      ? ` · ${sourceItems.find((parent) => parent.id === item.parentId)?.title || "Subtask"}`
                      : ""}
                  </button>
                )}
              </div>
              <button
                className="task-description"
                aria-label={`Description for ${item.title}`}
                onClick={() => onEdit(item)}
              >
                <small className="item-description">
                  {item.description ||
                    (lists.find((list) => list.id === item.listId)?.kind ===
                    "shopping"
                      ? item.quantity
                      : "")}
                </small>
              </button>
            </div>
            <button
              className="task-date"
              onClick={() => onEdit(item)}
              aria-label={`Details for ${item.title}`}
            >
              {item.urgent && <span className="urgent">! Urgent</span>}
              {item.dueDate && (
                <time
                  className={
                    item.dueDate < today && !item.completed
                      ? "overdue-date"
                      : ""
                  }
                  dateTime={item.dueDate}
                >
                  {item.dueDate === today
                    ? "Today"
                    : `${item.dueDate.slice(8)}.${item.dueDate.slice(5, 7)}`}
                </time>
              )}
            </button>
            {children.length > 0 && (
              <button
                className="collapse-task"
                aria-label={`${closed ? "Expand" : "Collapse"} ${item.title}`}
                aria-expanded={!closed}
                onClick={() =>
                  setCollapsed((old) => {
                    const next = new Set(old);
                    if (next.has(item.id)) next.delete(item.id);
                    else next.add(item.id);
                    return next;
                  })
                }
              >
                <ChevronRight size={15} className={closed ? "" : "expanded"} />
              </button>
            )}
            {target && (
              <span className="drop-label">
                {drag.mode === "nest" ? "Make subtask" : `Place ${drag.mode}`}
              </span>
            )}
          </div>
        </SwipeTask>
        {children.length > 0 && (
          <Collapse open={!closed}>
            {children.map((child) => render(child, depth + 1))}
          </Collapse>
        )}
        <div
          data-drop-after={item.id}
          className={`task-drop-gap ${target && drag.mode === "after" ? "active" : ""}`}
          aria-hidden="true"
        />
      </div>
    );
  };
  return (
    <div className="task-tree" ref={tree}>
      <p className="sr-only" aria-live="polite">
        {drag
          ? `${drag.source.title}: ${drag.mode} ${drag.target.title}. Use arrows to choose a target, right to nest, Enter to drop, Escape to cancel.`
          : ""}
      </p>
      {ordered
        .filter(
          (item) =>
            !item.parentId ||
            !items.some((parent) => parent.id === item.parentId),
        )
        .map((item) => render(item, 0))}
    </div>
  );
}
