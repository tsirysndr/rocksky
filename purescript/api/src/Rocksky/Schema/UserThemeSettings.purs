module Rocksky.Schema.UserThemeSettings (settings, Row) where

import Data.JSDate (JSDate)
import Data.Nullable (Nullable)
import Drizzle.Dialect (Postgres)
import Drizzle.PG.Schema (table, text, timestamp, jsonb, defaultNow)
import Drizzle.Schema (Column, Table, notNull, primaryKey)
import Foreign (Foreign)
import Prelude ((#))

type Row =
  { userId :: String
  , currentTheme :: Nullable String
  , themes :: Foreign
  , createdAt :: JSDate
  , updatedAt :: JSDate
  }

settings
  :: Table Postgres
       ( userId :: Column Postgres String
       , currentTheme :: Column Postgres (Nullable String)
       , themes :: Column Postgres Foreign
       , createdAt :: Column Postgres JSDate
       , updatedAt :: Column Postgres JSDate
       )
settings = table "user_theme_settings"
  { userId: text "user_id" # notNull # primaryKey
  , currentTheme: text "current_theme"
  , themes: jsonb "themes" # notNull
  , createdAt: timestamp "created_at" # notNull # defaultNow
  , updatedAt: timestamp "updated_at" # notNull # defaultNow
  }
