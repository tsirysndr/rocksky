module Rocksky.Xrpc.App.Rocksky.Theme.GetThemeSettings (register, view) where

import Prelude
import Atproto.XrpcServer (HandlerOutput(..))
import Atproto.XrpcServer as Xrpc
import Control.Alt ((<|>))
import Data.Array (head)
import Data.JSDate (toISOString)
import Data.Maybe (Maybe(..))
import Drizzle.Builder (innerJoin, limit, run, selectFieldsFrom)
import Drizzle.Query (where_)
import Drizzle.SQL as SQL
import Drizzle.Schema (columns, toSQL)
import Effect (Effect)
import Effect.Aff (Aff)
import Effect.Class (liftEffect)
import Foreign (Foreign)
import Rocksky.Context (Context)
import Rocksky.Lexicon (Server)
import Rocksky.Lib.Foreign (omitNulls, toForeign)
import Rocksky.Lib.RepoSettings (nowIso)
import Rocksky.Schema as T
import Rocksky.Schema.UserThemeSettings as Theme
import Rocksky.Xrpc.Util (authDid, paramString)

view :: Theme.Row -> Aff Foreign
view row = do
  createdAt <- liftEffect (toISOString row.createdAt)
  updatedAt <- liftEffect (toISOString row.updatedAt)
  pure (omitNulls (toForeign { currentTheme: row.currentTheme, themes: row.themes, createdAt, updatedAt }))

register :: Server -> Context -> Effect Unit
register server ctx = Xrpc.method server "app.rocksky.theme.getThemeSettings"
  { auth: Just ctx.authVerifier
  , handler: \input -> case paramString input "did" <|> authDid input of
      Nothing -> pure (FailureNamed 401 "AuthRequired" "Provide a DID or sign in.")
      Just actor -> do
        let c = columns Theme.settings
        rows :: Array Theme.Row <- run ctx.db
          ( selectFieldsFrom
              { userId: toSQL c.userId
              , currentTheme: toSQL c.currentTheme
              , themes: toSQL c.themes
              , createdAt: toSQL c.createdAt
              , updatedAt: toSQL c.updatedAt
              }
              Theme.settings
              # innerJoin T.users (SQL.eq (toSQL T.usersC.id) (toSQL c.userId))
              # where_ (SQL.or (SQL.eq (toSQL T.usersC.did) (SQL.string actor)) (SQL.eq (toSQL T.usersC.handle) (SQL.string actor)))
              # limit 1
          )
        case head rows of
          Just row -> Json <$> view row
          Nothing -> do
            createdAt <- nowIso
            pure (Json (toForeign { themes: [] :: Array Foreign, createdAt }))
  }
