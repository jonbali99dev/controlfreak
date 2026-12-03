const hues = [
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "violet",
  "pink",
];
const shades = [
  {
    name: "Deep",
    values: [
      "#7f1d1d",
      "#7c2d12",
      "#713f12",
      "#14532d",
      "#134e4a",
      "#1e3a8a",
      "#4c1d95",
      "#831843",
    ],
  },
  {
    name: "Strong",
    values: [
      "#dc2626",
      "#ea580c",
      "#ca8a04",
      "#16a34a",
      "#0d9488",
      "#2563eb",
      "#7c3aed",
      "#db2777",
    ],
  },
  {
    name: "Soft",
    values: [
      "#f87171",
      "#fb923c",
      "#facc15",
      "#4ade80",
      "#2dd4bf",
      "#60a5fa",
      "#a78bfa",
      "#f472b6",
    ],
  },
  {
    name: "Pale",
    values: [
      "#fecaca",
      "#fed7aa",
      "#fef08a",
      "#bbf7d0",
      "#99f6e4",
      "#bfdbfe",
      "#ddd6fe",
      "#fbcfe8",
    ],
  },
];
export const HEADER_COLOURS = shades.flatMap((shade) =>
  shade.values.map((value, index) => ({
    name: `${shade.name} ${hues[index]}`,
    value,
  })),
);
export const HEADER_COLOUR_VALUES = HEADER_COLOURS.map(
  (colour) => colour.value,
) as [string, ...string[]];
function luminance(hex: string) {
  const rgb = [1, 3, 5]
    .map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255)
    .map((value) =>
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
    );
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
export function contrastRatio(background: string, foreground: string) {
  const a = luminance(background),
    b = luminance(foreground);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
export function foregroundFor(background: string) {
  return contrastRatio(background, "#000000") >=
    contrastRatio(background, "#ffffff")
    ? "#000000"
    : "#ffffff";
}
