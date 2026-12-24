import { type InferInsertModel, type InferSelectModel } from "drizzle-orm";
import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import users from "./users";

/// One CSS custom property of a stored theme.
export type ThemeVariable = { name: string; value: string };

/// A theme the user wrote in the appearance editor.
export type StoredTheme = {
  id: string;
  name: string;
  base: "dark" | "light";
  variables: ThemeVariable[];
};

// Appearance settings live in the database rather than in a repo record, so
// they need no extra OAuth scope and sync as soon as the user signs in.
const userThemeSettings = pgTable("user_theme_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  currentTheme: text("current_theme"),
  themes: jsonb("themes").$type<StoredTheme[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export type SelectUserThemeSettings = InferSelectModel<
  typeof userThemeSettings
>;
export type InsertUserThemeSettings = InferInsertModel<
  typeof userThemeSettings
>;

export default userThemeSettings;
