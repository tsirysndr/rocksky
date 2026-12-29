module Rocksky.ActorProfile (app) where

import Prelude
import Atproto.Api (Agent)
import Atproto.Identity (IdResolver)
import Control.Promise (Promise, fromAff)
import Data.Nullable (Nullable, toNullable)
import Effect (Effect)
import Hono as Hono
import Rocksky.Context (Context)
import Rocksky.Lib.Agent (createAgent)
import Rocksky.Lib.Env (env)

foreign import appImpl :: IdResolver -> String -> (String -> Effect (Promise (Nullable Agent))) -> Effect Hono.App

app :: Context -> Effect Hono.App
app ctx = appImpl ctx.baseIdResolver env."JWT_SECRET" (\did -> fromAff (toNullable <$> createAgent ctx did))
