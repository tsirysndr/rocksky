import type { ReactNode } from "react";
export type DirectoryLinkProps = {
  to: string;
  className?: string;
  children: ReactNode;
};
export * from "../../events";

export type Filters = {
  q?: string;
  city?: string;
  country?: string;
  when?: string;
  genre?: string;
  kind?: string;
  mine?: string;
  scope?: "all";
};
export function parseFilters(input: Record<string, unknown>): Filters {
  const result: Filters = {};
  for (const key of [
    "q",
    "city",
    "country",
    "when",
    "genre",
    "kind",
    "mine",
  ] as const) {
    const value =
      key === "q" && typeof input[key] === "number"
        ? String(input[key])
        : input[key];
    if (typeof value === "string" && value.trim())
      result[key] = value.slice(0, 160);
  }
  if (input.scope === "all") result.scope = "all";
  if (result.country) result.country = result.country.toUpperCase();
  return result;
}

export type ReadEvents = (
  method: string,
  params: Record<string, unknown>,
  opts: { signal: AbortSignal },
) => Promise<unknown>;
