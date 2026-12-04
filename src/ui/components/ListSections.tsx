import { useRef, useState, type ReactNode } from "react";
import {
  ChevronRight,
  GripVertical,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import type { List } from "../../domain/contracts";
import { ColourTrigger } from "./ColourPicker";
import { colourClass, colourStyle } from "../lib/colours";
import { Button } from "./ui/button";

export function ListSections({
  lists,
  selected,
  scope,
  count,
  renderItems,
  onAdd,
  onEdit,
  onColour,
  onMove,
}: {
  lists: List[];
  selected: string;
  scope: string;
  count: (list: List) => number;
  renderItems: (list: List) => ReactNode;
  onAdd: (list: List) => void;
  onEdit: (list: List) => void;
  onColour: (list: List) => void;
  onMove: (source: List, target: List, after: boolean) => void;
}) {
  const [preferences, setPreferences] = useState<Record<string, boolean>>(
    () => {
      try {
        const value: unknown = JSON.parse(
          localStorage.getItem("cf-list-collapse") || "{}",
        );
        return value && typeof value === "object" && !Array.isArray(value)
          ? Object.fromEntries(
              Object.entries(value).filter(
                ([, closed]) => typeof closed === "boolean",
              ),
            )
          : {};
      } catch {
        return {};
      }
    },
  );
  const [drag, setDrag] = useState<{
    source: List;
    target: List;
    after: boolean;
  } | null>(null);
  const dragging = useRef(drag);
  const update = (value: typeof drag) => {
    dragging.current = value;
    setDrag(value);
  };
  const finish = () => {
    const current = dragging.current;
    update(null);
    if (current && current.source.id !== current.target.id)
      onMove(current.source, current.target, current.after);
  };
  const render = (list: List): ReactNode => {
    const key = `${scope}:${selected}:${list.id}`;
    const closed =
      preferences[key] ?? (selected === "all" || list.id !== selected);
    const toggle = (value: boolean) =>
      setPreferences((old) => {
        const next = { ...old, [key]: value };
        try {
          localStorage.setItem("cf-list-collapse", JSON.stringify(next));
        } catch {
          /* Preferences are optional. */
        }
        return next;
      });
    return (
      <section
        key={list.id}
        data-list-id={list.id}
        className={`task-section list-section ${drag?.target.id === list.id && drag.source.id !== list.id ? (drag.after ? "list-drop-after" : "list-drop-before") : ""}`}
      >
        <div
          data-list-header={list.id}
          className={`section-label ${colourClass(list.color)}`}
          style={colourStyle(list.color)}
        >
          <button
            className="drag-handle"
            aria-label={`Reorder list ${list.title}`}
            aria-pressed={drag?.source.id === list.id}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              update({ source: list, target: list, after: false });
            }}
            onPointerMove={(e) => {
              if (dragging.current?.source.id !== list.id) return;
              const header = document
                .elementFromPoint(e.clientX, e.clientY)
                ?.closest<HTMLElement>("[data-list-header]");
              const target = lists.find(
                (row) => row.id === header?.dataset.listHeader,
              );
              if (header && target && target.parentId === list.parentId)
                update({
                  source: list,
                  target,
                  after:
                    e.clientY >
                    header.getBoundingClientRect().top +
                      header.getBoundingClientRect().height / 2,
                });
            }}
            onPointerUp={finish}
            onPointerCancel={() => update(null)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
              e.preventDefault();
              const siblings = lists.filter(
                (row) => row.parentId === list.parentId,
              );
              const target =
                siblings[
                  siblings.findIndex((row) => row.id === list.id) +
                    (e.key === "ArrowUp" ? -1 : 1)
                ];
              if (target) onMove(list, target, e.key === "ArrowDown");
            }}
          >
            <GripVertical size={16} />
          </button>
          <button
            className="list-collapse"
            aria-label={`${closed ? "Expand" : "Collapse"} list ${list.title}`}
            aria-expanded={!closed}
            onClick={() => toggle(!closed)}
          >
            <ChevronRight size={16} className={closed ? "" : "expanded"} />
            <h2>{list.title}</h2>
            <span>{count(list)}</span>
          </button>
          <ColourTrigger
            title={list.title}
            value={list.color}
            onClick={() => onColour(list)}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Edit list ${list.title}`}
            onClick={() => onEdit(list)}
          >
            <SlidersHorizontal size={16} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Add item to ${list.title}`}
            onClick={() => {
              toggle(false);
              onAdd(list);
            }}
          >
            <Plus size={18} />
          </Button>
        </div>
        {!closed && (
          <div className="list-content">
            {renderItems(list)}
            {lists.filter((child) => child.parentId === list.id).map(render)}
          </div>
        )}
      </section>
    );
  };
  const roots =
    selected === "all"
      ? lists.filter((list) => !list.parentId)
      : lists.filter((list) => list.id === selected);
  return (
    <div className="list-sections">
      {roots.map(render)}
      <span className="sr-only" aria-live="polite">
        {drag
          ? `Moving ${drag.source.title} ${drag.after ? "after" : "before"} ${drag.target.title}`
          : ""}
      </span>
    </div>
  );
}
