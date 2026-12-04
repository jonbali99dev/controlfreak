import { useRef, useState, type ReactNode } from "react";

export function SwipeTask({
  title,
  onDelete,
  children,
}: {
  title: string;
  onDelete: () => Promise<void>;
  children: ReactNode;
}) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const gesture = useRef<{
    x: number;
    y: number;
    offset: number;
    horizontal: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const remove = async () => {
    if (deleting) return;
    setDeleting(true);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      await new Promise((resolve) => setTimeout(resolve, 180));
    try {
      await onDelete();
    } finally {
      setDeleting(false);
      setOffset(0);
    }
  };
  return (
    <div className={`swipe-task ${deleting ? "is-deleting" : ""}`}>
      <button
        className="swipe-delete"
        aria-label={`Delete ${title}`}
        tabIndex={offset < 0 ? 0 : -1}
        disabled={deleting}
        onClick={() => void remove()}
      >
        Delete
      </button>
      <div
        className={`swipe-content ${dragging ? "is-swiping" : ""}`}
        style={{ transform: `translateX(${offset}px)` }}
        onClickCapture={(event) => {
          if (suppressClick.current) {
            event.preventDefault();
            event.stopPropagation();
            suppressClick.current = false;
          }
        }}
        onPointerDown={(event) => {
          if (
            event.button !== 0 ||
            (event.target as HTMLElement).closest(
              ".drag-handle, input, .collapse-task",
            )
          )
            return;
          suppressClick.current = false;
          gesture.current = {
            x: event.clientX,
            y: event.clientY,
            offset,
            horizontal: false,
          };
        }}
        onPointerMove={(event) => {
          const g = gesture.current;
          if (!g) return;
          const dx = event.clientX - g.x,
            dy = event.clientY - g.y;
          if (
            !g.horizontal &&
            Math.abs(dy) > Math.abs(dx) &&
            Math.abs(dy) > 8
          ) {
            gesture.current = null;
            return;
          }
          if (!g.horizontal && Math.abs(dx) > 10) {
            g.horizontal = true;
            setDragging(true);
            suppressClick.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
          }
          if (g.horizontal)
            setOffset(
              Math.max(
                -event.currentTarget.clientWidth,
                Math.min(0, g.offset + dx),
              ),
            );
        }}
        onPointerUp={(event) => {
          const g = gesture.current;
          gesture.current = null;
          setDragging(false);
          if (!g?.horizontal) return;
          const distance = Math.max(0, -(g.offset + event.clientX - g.x));
          if (distance > event.currentTarget.clientWidth / 2) void remove();
          else setOffset(distance > 35 ? -80 : 0);
        }}
        onPointerCancel={() => {
          gesture.current = null;
          setDragging(false);
          setOffset(0);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOffset(0);
        }}
      >
        {children}
      </div>
    </div>
  );
}
