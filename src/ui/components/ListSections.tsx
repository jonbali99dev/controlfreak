import {
  useRef,
  useState,
  useLayoutEffect,
  useImperativeHandle,
  type Ref,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  ChevronRight,
  CornerDownRight,
  CornerUpLeft,
  Plus,
} from "lucide-react";
import type { List } from "../../domain/contracts";
import { ColourTrigger } from "./ColourPicker";
import { colourClass, colourStyle } from "../lib/colours";
import { useHoldDrag } from "../lib/use-hold-drag";
import { Collapse } from "./Collapse";
import { SectionTabs } from "./SectionTabs";
import { Button } from "./ui/button";

export type ListSectionsHandle = { reveal: (id: string) => void };

export function ListSections({
  ref,
  onNewSublist,
  lists,
  selected,
  scope,
  count,
  renderItems,
  onAdd,
  onColour,
  onNavigate,
  onMove,
}: {
  ref?: Ref<ListSectionsHandle>;
  onNewSublist: (list: List) => void;
  lists: List[];
  selected: string;
  scope: string;
  count: (list: List) => number;
  renderItems: (list: List) => ReactNode;
  onAdd: (list: List) => void;
  onColour: (list: List) => void;
  onNavigate: (list: List) => void;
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
  const setClosed = (id: string, closed: boolean) =>
    setPreferences((old) => {
      const next = { ...old, [`${scope}:${selected}:${id}`]: closed };
      try {
        localStorage.setItem("cf-list-collapse", JSON.stringify(next));
      } catch {
        /* Optional preference. */
      }
      return next;
    });
  useImperativeHandle(ref, () => ({ reveal: (id) => setClosed(id, false) }));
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
  const container = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, number>());
  const previousSelected = useRef(selected);
  const previousSiblings = useRef(new Map<string, string>());
  useLayoutEffect(() => {
    const next = new Map<string, number>();
    const siblings = new Map<string, string>();
    lists.forEach((list) => {
      const parent = list.parentId || "root";
      siblings.set(parent, `${siblings.get(parent) || ""}|${list.id}`);
    });
    container.current
      ?.querySelectorAll<HTMLElement>("[data-list-id]")
      .forEach((row) => {
        row.getAnimations().forEach((animation) => animation.cancel());
        const top = row.getBoundingClientRect().top + window.scrollY;
        const old = positions.current.get(row.dataset.listId!);
        const parent =
          lists.find((list) => list.id === row.dataset.listId)?.parentId ||
          "root";
        if (
          previousSelected.current === selected &&
          previousSiblings.current.get(parent) !== siblings.get(parent) &&
          old !== undefined &&
          old !== top &&
          !matchMedia("(prefers-reduced-motion: reduce)").matches
        )
          row.animate(
            [{ translate: `0 ${old - top}px` }, { translate: "0 0" }],
            { duration: 240, easing: "cubic-bezier(.2,.7,.3,1)" },
          );
        next.set(row.dataset.listId!, top);
      });
    positions.current = next;
    previousSelected.current = selected;
    previousSiblings.current = siblings;
  });
  const hold = useHoldDrag<List>({
    start: (list) => update({ source: list, target: list, after: false }),
    move: (list, x, y) => {
      void x;
      const headers = [
        ...(container.current?.querySelectorAll<HTMLElement>(
          "[data-list-header]",
        ) || []),
      ];
      const candidates = headers
        .map((header) => ({
          header,
          target: lists.find((row) => row.id === header.dataset.listHeader),
          rect: header.getBoundingClientRect(),
        }))
        .filter(
          ({ target }) =>
            target &&
            target.id !== list.id &&
            target.parentId === list.parentId,
        );
      candidates.sort(
        (a, b) =>
          Math.max(a.rect.top - y, 0, y - a.rect.bottom) -
          Math.max(b.rect.top - y, 0, y - b.rect.bottom),
      );
      const nearest = candidates[0];
      if (!nearest?.target) return;
      const old = dragging.current;
      const middle = nearest.rect.top + nearest.rect.height / 2;
      const after =
        old?.target.id === nearest.target.id && Math.abs(y - middle) < 7
          ? old.after
          : y > middle;
      if (old?.target.id !== nearest.target.id || old.after !== after)
        update({ source: list, target: nearest.target, after });
    },
    finish,
    cancel: () => update(null),
  });
  const render = (list: List, depth = 0): ReactNode => {
    const key = `${scope}:${selected}:${list.id}`;
    const closed =
      preferences[key] ?? (selected === "all" || list.id !== selected);
    const toggle = (value: boolean) => setClosed(list.id, value);
    const children = lists.filter((child) => child.parentId === list.id);
    const parent = lists.find((entry) => entry.id === list.parentId);
    return (
      <section
        key={list.id}
        data-list-id={list.id}
        style={{ "--list-indent": `${depth * 29}px` } as CSSProperties}
        className={`task-section list-section ${drag?.target.id === list.id && drag.source.id !== list.id ? (drag.after ? "list-drop-after" : "list-drop-before") : ""}`}
      >
        {(selected === "all" || list.id !== selected) && (
          <div
            {...hold(list)}
            role="group"
            tabIndex={0}
            aria-label={`Reorder list ${list.title}`}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return;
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
            data-list-header={list.id}
            className={`section-label ${colourClass(list.color)} ${drag?.source.id === list.id ? "dragging" : ""}`}
            style={colourStyle(list.color)}
          >
            <button
              className="list-collapse"
              aria-label={`${closed ? "Expand" : "Collapse"} list ${list.title}`}
              aria-expanded={!closed}
              onClick={() => toggle(!closed)}
            >
              <ChevronRight size={16} className={closed ? "" : "expanded"} />
            </button>
            <button
              className="list-heading-link"
              aria-label={`Open list ${list.title}`}
              onClick={() => onNavigate(list)}
            >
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
              aria-label={`Add item to ${list.title}`}
              onClick={() => {
                toggle(false);
                onAdd(list);
              }}
            >
              <Plus size={18} />
            </Button>
          </div>
        )}
        {list.id === selected ? (
          <>
            <SectionTabs targetId="list-guide">
              <div className="list-guide" aria-label="List guide">
                {parent && (
                  <button
                    className="guide-parent"
                    aria-label={`Back to list ${parent.title}`}
                    onClick={() => onNavigate(parent)}
                  >
                    <CornerUpLeft size={16} />
                    {parent.title}
                  </button>
                )}
                <button
                  aria-label={`${closed ? "Expand" : "Collapse"} main list`}
                  aria-expanded={!closed}
                  onClick={() => toggle(!closed)}
                >
                  <ChevronRight
                    size={16}
                    className={closed ? "" : "expanded"}
                  />
                  Main list
                </button>
                {children
                  .filter((child) => child.showAsTab !== false)
                  .map((child) => (
                    <button
                      key={child.id}
                      className={`guide-sublist ${colourClass(child.color)}`}
                      style={colourStyle(child.color)}
                      aria-label={`Open sublist ${child.title}`}
                      onClick={() => onNavigate(child)}
                    >
                      <CornerDownRight size={16} />
                      {child.title}
                    </button>
                  ))}
                {!list.parentId && (
                  <Button
                    variant="ghost"
                    aria-label="New sublist"
                    onClick={() => onNewSublist(list)}
                  >
                    <Plus size={16} />
                    Sublist
                  </Button>
                )}
              </div>
            </SectionTabs>
            <Collapse open={!closed}>{renderItems(list)}</Collapse>
            <div className="list-content">
              {children.map((child) => render(child, depth + 1))}
            </div>
          </>
        ) : (
          <Collapse open={!closed}>
            <div className="list-content">
              {renderItems(list)}
              {children.map((child) => render(child, depth + 1))}
            </div>
          </Collapse>
        )}
      </section>
    );
  };
  const roots =
    selected === "all"
      ? lists.filter((list) => !list.parentId)
      : lists.filter((list) => list.id === selected);
  return (
    <div className="list-sections" ref={container}>
      {roots.map((list) => render(list))}
      <span className="sr-only" aria-live="polite">
        {drag
          ? `Moving ${drag.source.title} ${drag.after ? "after" : "before"} ${drag.target.title}`
          : ""}
      </span>
    </div>
  );
}
