import { useLayoutEffect, useRef, type ReactNode } from "react";

// Measure both endpoints, including close, without retaining hidden editors.
export function Collapse({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  const container = useRef<HTMLDivElement>(null);
  const previous = useRef(0);
  useLayoutEffect(() => {
    const element = container.current!;
    const from = element.getAnimations().length
      ? element.getBoundingClientRect().height
      : previous.current;
    element.getAnimations().forEach((animation) => animation.cancel());
    const height = open ? element.scrollHeight : 0;
    if (
      !matchMedia("(prefers-reduced-motion: reduce)").matches &&
      previous.current !== height
    )
      element.animate(
        [
          {
            height: `${from}px`,
            opacity: previous.current ? 1 : 0,
          },
          { height: `${height}px`, opacity: open ? 1 : 0 },
        ],
        { duration: 220, easing: "cubic-bezier(.2,.7,.3,1)" },
      );
    previous.current = height;
  }, [open, children]);
  return (
    <div ref={container} className="animated-collapse">
      {open ? children : null}
    </div>
  );
}
