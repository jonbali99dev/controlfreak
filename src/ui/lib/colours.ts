import type { CSSProperties } from "react";
import { foregroundFor } from "../../domain/colours";
export const colourClass = (colour?: string | null) =>
  colour ? "accented" : "";
export function colourStyle(colour?: string | null): CSSProperties | undefined {
  if (!colour) return undefined;
  return {
    "--accent": colour,
    "--accent-ink": foregroundFor(colour),
  } as CSSProperties;
}
