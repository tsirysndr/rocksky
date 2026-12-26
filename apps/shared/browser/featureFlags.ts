const DJ_CONSOLE_HANDLES = new Set(["tsiry-sandratraina.com"]);

export function djConsoleEnabled(handle?: string | null): boolean {
  if (!handle) return false;
  return DJ_CONSOLE_HANDLES.has(handle.replace(/^@/, "").toLowerCase());
}
