import type { Agent } from "@atproto/api";
import type { Database } from "../db";
import { personalSpaces as routes } from "@rocksky/personal-spaces/app.mjs";

export function personalSpaces(deps: {
  db: Database;
  mirrored: (uri: string) => Promise<boolean>;
  verify: (
    token: string,
  ) => Promise<{ did?: string; type?: string; exp?: number }>;
  agent: (did: string) => Promise<Agent | null>;
}) {
  return routes({ ...deps, db: () => deps.db });
}
