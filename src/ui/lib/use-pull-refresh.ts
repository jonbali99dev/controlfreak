import { useEffect, useRef, useState } from "react";

// Own the top-edge gesture so a native reload cannot interrupt the draft push.
export function usePullRefresh(refresh: () => Promise<void>, blocked: boolean) {
  const [distance, setDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [ready, setReady] = useState(false);
  const running = useRef(false);
  useEffect(() => {
    let start: { x: number; y: number } | null = null;
    let pulled = 0;
    const reset = () => {
      start = null;
      pulled = 0;
      setDistance(0);
      setReady(false);
    };
    const begin = (event: TouchEvent) => {
      if (
        blocked ||
        running.current ||
        window.scrollY > 0 ||
        event.touches.length !== 1 ||
        (event.target as Element).closest(
          "input,textarea,select,button,[role=dialog]",
        )
      )
        return;
      start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    };
    const move = (event: TouchEvent) => {
      if (!start) return;
      if (event.touches.length !== 1 || window.scrollY > 0) {
        reset();
        return;
      }
      const y = event.touches[0].clientY - start.y;
      if (y < 0 || Math.abs(event.touches[0].clientX - start.x) > Math.abs(y)) {
        reset();
        return;
      }
      if (y > 8) {
        if (document.querySelector(".dragging")) {
          reset();
          return;
        }
        event.preventDefault();
        pulled = y;
        setDistance(Math.min(y * 0.18, 90));
        setReady(y >= window.innerHeight / 2);
      }
    };
    const end = () => {
      const ready = pulled >= window.innerHeight / 2;
      reset();
      if (!ready || running.current) return;
      running.current = true;
      setRefreshing(true);
      void refresh().finally(() => {
        running.current = false;
        setRefreshing(false);
      });
    };
    document.addEventListener("touchstart", begin, { passive: true });
    document.addEventListener("touchmove", move, { passive: false });
    document.addEventListener("touchend", end);
    document.addEventListener("touchcancel", reset);
    return () => {
      document.removeEventListener("touchstart", begin);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", end);
      document.removeEventListener("touchcancel", reset);
    };
  }, [refresh, blocked]);
  return { distance, refreshing, ready };
}
