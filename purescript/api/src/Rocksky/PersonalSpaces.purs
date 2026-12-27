module Rocksky.PersonalSpaces (app, privateAt, privateNow, saveListen) where

import Prelude
import Atproto.Api (Agent)
import Control.Promise (Promise, fromAff, toAffE)
import Data.Array (null)
import Data.Nullable (Nullable, toNullable)
import Drizzle.Builder (limit, run, selectFieldsFrom)
import Drizzle.Query (where_)
import Drizzle.SQL as SQL
import Drizzle.Schema (toSQL)
import Effect (Effect)
import Effect.Aff (Aff)
import Hono as Hono
import Rocksky.Context (Context)
import Rocksky.Db (Database)
import Rocksky.Lib.Agent (createAgent)
import Rocksky.Lib.Env (env)
import Rocksky.Schema as T
import Rocksky.Types.Track (Track)

foreign import appImpl :: Database -> String -> (String -> Effect (Promise (Nullable Agent))) -> (String -> Effect (Promise Boolean)) -> Effect Hono.App
foreign import enabledImpl :: Database -> String -> String -> Effect (Promise Boolean)
foreign import saveImpl :: Agent -> String -> Track -> String -> Effect (Promise Unit)

app :: Context -> Effect Hono.App
app ctx = appImpl ctx.sqliteDb env."JWT_SECRET" (\did -> fromAff (toNullable <$> createAgent ctx did)) mirrored
  where
  mirrored uri = fromAff do
    rows :: Array { id :: String } <- run ctx.db
      (selectFieldsFrom { id: toSQL T.navidromePlaylistsC.id } T.navidromePlaylists
        # where_ (SQL.eq (toSQL T.navidromePlaylistsC.uri) (SQL.string uri)) # limit 1)
    pure (not (null rows))

privateAt :: Context -> String -> String -> Aff Boolean
privateAt ctx did key = toAffE (enabledImpl ctx.sqliteDb did key)

privateNow :: Context -> String -> Aff Boolean
privateNow ctx did = privateAt ctx did ""

saveListen :: Agent -> String -> Track -> String -> Aff Unit
saveListen agent did track key = toAffE (saveImpl agent did track key)
