module Rocksky.Xrpc.App.Rocksky.Theme.PutThemeSettings (register) where

import Prelude
import Atproto.XrpcServer (HandlerOutput(..))
import Atproto.XrpcServer as Xrpc
import Data.Array (head)
import Data.JSDate (now)
import Data.Maybe (Maybe(..), fromMaybe)
import Drizzle.Builder (insertForeign, limit, onConflictDoUpdate, run, runInsertReturning, selectFieldsFrom)
import Drizzle.Query (where_)
import Drizzle.SQL as SQL
import Drizzle.Schema (columns, toSQL)
import Effect (Effect)
import Effect.Class (liftEffect)
import Rocksky.Context (Context)
import Rocksky.Lexicon (Server)
import Rocksky.Lib.Foreign (path, toForeign)
import Rocksky.Schema as T
import Rocksky.Schema.UserThemeSettings as Theme
import Rocksky.Xrpc.App.Rocksky.Theme.GetThemeSettings (view)
import Rocksky.Xrpc.Util (authDid, inputBody)

register :: Server -> Context -> Effect Unit
register server ctx = Xrpc.method server "app.rocksky.theme.putThemeSettings"
  { auth: Just ctx.authVerifier
  , handler: \input -> case authDid input of
      Nothing -> pure (FailureNamed 401 "AuthRequired" "Sign in to save themes.")
      Just did -> do
        users :: Array { id :: String } <- run ctx.db
          ( selectFieldsFrom { id: toSQL T.usersC.id } T.users
              # where_ (SQL.eq (toSQL T.usersC.did) (SQL.string did))
              # limit 1
          )
        case head users of
          Nothing -> pure (FailureNamed 401 "AuthRequired" "Unknown user.")
          Just user -> do
            let
              c = columns Theme.settings
              body = fromMaybe (toForeign {}) (inputBody input)
              -- Keep omitted fields on conflict. Inserts use the table defaults.
              field name col = fromMaybe (toForeign (SQL.template [ "", "" ] [ col ])) (path name body)
            updatedAt <- liftEffect now
            rows :: Array Theme.Row <- runInsertReturning ctx.db
              ( insertForeign Theme.settings
                  [ toForeign
                      { userId: user.id
                      , currentTheme: fromMaybe (toForeign (SQL.raw "DEFAULT")) (path "currentTheme" body)
                      , themes: fromMaybe (toForeign (SQL.raw "DEFAULT")) (path "themes" body)
                      }
                  ]
                  # onConflictDoUpdate
                      { target: [ toSQL c.userId ]
                      , where_: Nothing
                      , set: { currentTheme: field "currentTheme" (toSQL c.currentTheme), themes: field "themes" (toSQL c.themes), updatedAt }
                      }
              )
            case head rows of
              Just row -> Json <$> view row
              Nothing -> pure (FailureNamed 500 "InternalError" "Could not save themes.")
  }
