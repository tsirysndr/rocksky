import { RockskyError } from "@rocksky/sdk";
import { rocksky } from "../lib/rocksky";
import {
  completeTheme,
  TOKENS,
  type Theme,
  type ThemeBase,
  type Token,
  type TokenValues,
} from "../themes";

// Wraps app.rocksky.theme.{getThemeSettings,putThemeSettings}, which persist
// the selected theme and the user's custom themes in the API's database: the
// cross-device source of truth.

export type ThemeVariable = { name: string; value: string };

export type CustomThemeRecord = {
  id: string;
  name: string;
  base: ThemeBase;
  variables: ThemeVariable[];
};

export type ThemeSettingsView = {
  currentTheme?: string;
  themes: CustomThemeRecord[];
  createdAt: string;
  updatedAt?: string;
};

export type ThemeSettingsPatch = {
  currentTheme?: string;
  themes?: CustomThemeRecord[];
};

export function toRecord(theme: Theme): CustomThemeRecord {
  return {
    id: theme.id,
    name: theme.name,
    base: theme.base,
    variables: TOKENS.map((name) => ({ name, value: theme.colors[name] })),
  };
}

export function fromRecord(record: CustomThemeRecord): Theme {
  const colors: Partial<TokenValues> = {};
  for (const { name, value } of record.variables) {
    if ((TOKENS as readonly string[]).includes(name)) {
      colors[name as Token] = value;
    }
  }
  return completeTheme({
    id: record.id,
    name: record.name,
    base: record.base === "light" ? "light" : "dark",
    colors: colors as TokenValues,
  });
}

/// The caller's own settings, or null when they have none yet.
export async function getThemeSettings(): Promise<ThemeSettingsView | null> {
  try {
    const res = await rocksky().get("app.rocksky.theme.getThemeSettings");
    return res as ThemeSettingsView;
  } catch (e: unknown) {
    if (e instanceof RockskyError && e.status === 404) return null;
    throw e;
  }
}

export async function putThemeSettings(
  patch: ThemeSettingsPatch,
): Promise<ThemeSettingsView> {
  const res = await rocksky().post("app.rocksky.theme.putThemeSettings", {
    body: patch,
  });
  return res as ThemeSettingsView;
}
