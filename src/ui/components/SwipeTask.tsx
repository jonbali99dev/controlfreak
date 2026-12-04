import { useRef, useState, type ReactNode } from "react";

export function SwipeTask({
  title,
  id,
  onDelete,
  children,
}: {
  title: string;
  id: string;
  onDelete: () => Promise<void>;
  children: ReactNode;
}) {
  const [armed, setArmed] = useState(false);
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
    <div
      data-motion-id={id}
      className={`swipe-task ${deleting ? "is-deleting" : ""} ${armed ? "delete-armed" : ""}`}
    >
      <button
        className="swipe-delete"
        aria-label={`Delete ${title}`}
        tabIndex={offset < 0 ? 0 : -1}
        disabled={deleting}
        onClick={() => void remove()}
      >
        {armed ? "Release" : "Delete"}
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
          if (event.currentTarget.querySelector(".dragging")) {
            gesture.current = null;
            setDragging(false);
            setOffset(0);
            return;
          }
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
          if (g.horizontal) {
            const distance = Math.max(0, -(g.offset + dx));
            const threshold = Math.max(
              200,
              event.currentTarget.clientWidth * 0.85,
            );
            setArmed(distance > threshold);
            setOffset(
              -Math.min(
                event.currentTarget.clientWidth,
                distance <= 80 ? distance : 80 + (distance - 80) * 0.55,
              ),
            );
          }
        }}
        onPointerUp={(event) => {
          const g = gesture.current;
          gesture.current = null;
          setDragging(false);
          if (!g?.horizontal) return;
          const distance = Math.max(0, -(g.offset + event.clientX - g.x));
          if (distance > Math.max(200, event.currentTarget.clientWidth * 0.85))
            void remove();
          else setOffset(distance > 35 ? -80 : 0);
          setArmed(false);
        }}
        onPointerCancel={() => {
          gesture.current = null;
          setDragging(false);
          setOffset(0);
          setArmed(false);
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
