import type { ThemeBase } from "./presets";

// Lets the browser parse any CSS colour (hex, rgb(), oklch(), color-mix()…)
// by painting it on a 1×1 canvas and reading the pixel back.
function rgb(color: string): [number, number, number] | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = "#000";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  // Fully transparent means the colour did not parse.
  return a === 0 ? null : [r, g, b];
}

/// Whether a background reads as dark or light, from its relative luminance.
export function inferBase(background: string, fallback: ThemeBase): ThemeBase {
  const parsed = rgb(background);
  if (!parsed) return fallback;
  const [r, g, b] = parsed.map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance < 0.4 ? "dark" : "light";
}
