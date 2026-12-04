import { normalizeHandle } from "./handle-lookup";

export function authUrl(gateway: string, handle?: string): string {
  const url = new URL(gateway);
  if (handle === undefined) {
    url.searchParams.delete("handle");
    url.searchParams.set("prompt", "create");
  } else {
    url.searchParams.delete("prompt");
    url.searchParams.set("handle", normalizeHandle(handle));
  }
  return url.toString();
}
