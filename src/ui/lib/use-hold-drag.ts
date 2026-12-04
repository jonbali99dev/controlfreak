import { useEffect, useRef, type HTMLAttributes } from "react";

// A tap remains a tap; scrolling/swiping before the hold cancels pickup.
export function useHoldDrag<T>({
  start,
  move,
  finish,
  cancel,
}: {
  start: (value: T) => void;
  move: (value: T, x: number, y: number) => void;
  finish: () => void;
  cancel: () => void;
}) {
  const callbacks = useRef({ start, move, finish, cancel });
  callbacks.current = { start, move, finish, cancel };
  const gesture = useRef<{
    value: T;
    x: number;
    y: number;
    active: boolean;
    element: HTMLElement;
    pointerId: number;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const suppressClick = useRef(false);
  const preview = useRef<HTMLElement | null>(null);
  const clearPreview = () => {
    preview.current?.remove();
    preview.current = null;
  };
  useEffect(() => {
    const preventScroll = (event: TouchEvent) => {
      if (gesture.current?.active && event.cancelable) event.preventDefault();
    };
    document.addEventListener("touchmove", preventScroll, { passive: false });
    return () => {
      document.removeEventListener("touchmove", preventScroll);
      if (gesture.current) clearTimeout(gesture.current.timer);
      preview.current?.remove();
    };
  }, []);
  const handlers = (value: T): HTMLAttributes<HTMLElement> => ({
    onPointerDown(event) {
      suppressClick.current = false;
      if (
        event.button !== 0 ||
        !event.isPrimary ||
        (event.target as HTMLElement).closest(
          "input,label,select,textarea,.collapse-task,.colour-chip,.list-badge,.section-label > .button",
        )
      )
        return;
      const current = {
        value,
        x: event.clientX,
        y: event.clientY,
        active: false,
        element: event.currentTarget,
        pointerId: event.pointerId,
        timer: setTimeout(() => {
          if (gesture.current !== current) return;
          current.active = true;
          suppressClick.current = true;
          current.element.setPointerCapture(current.pointerId);
          const rect = current.element.getBoundingClientRect();
          const clone = current.element.cloneNode(true) as HTMLElement;
          clone.classList.add("drag-preview");
          clone.setAttribute("aria-hidden", "true");
          clone.inert = true;
          Object.assign(clone.style, {
            top: `${rect.top}px`,
            left: `${rect.left}px`,
            width: `${rect.width}px`,
          });
          document.body.appendChild(clone);
          preview.current = clone;
          callbacks.current.start(current.value);
        }, 350),
      };
      gesture.current = current;
    },
    onPointerMove(event) {
      const current = gesture.current;
      if (!current) return;
      if (!current.active) {
        if (
          Math.hypot(event.clientX - current.x, event.clientY - current.y) > 8
        ) {
          clearTimeout(current.timer);
          gesture.current = null;
        }
        return;
      }
      event.preventDefault();
      if (preview.current)
        preview.current.style.translate = `${event.clientX - current.x}px ${event.clientY - current.y}px`;
      callbacks.current.move(current.value, event.clientX, event.clientY);
      // Keep long lists usable without lifting the picked-up row.
      const edge = 80;
      if (event.clientY < edge) window.scrollBy(0, -12);
      else if (event.clientY > window.innerHeight - 150) window.scrollBy(0, 12);
    },
    onPointerLeave() {
      const current = gesture.current;
      if (current && !current.active) {
        clearTimeout(current.timer);
        gesture.current = null;
      }
    },
    onPointerUp() {
      const current = gesture.current;
      gesture.current = null;
      clearPreview();
      if (!current) return;
      clearTimeout(current.timer);
      if (current.active) callbacks.current.finish();
    },
    onPointerCancel() {
      const current = gesture.current;
      gesture.current = null;
      clearPreview();
      if (current) clearTimeout(current.timer);
      if (current?.active) callbacks.current.cancel();
    },
    onClickCapture(event) {
      if (!suppressClick.current) return;
      event.preventDefault();
      event.stopPropagation();
      suppressClick.current = false;
    },
    onContextMenu(event) {
      event.preventDefault();
    },
  });
  return handlers;
}
