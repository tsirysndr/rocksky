-- | `GET /now-playing/stream?did=`: the profile bar's two sources as one event
-- | stream. The per-profile watcher lives in Sse.js; this module only owns the
-- | connection: subscribe, heartbeat, tear down.
module Rocksky.Nowplaying.Sse (app) where

import Prelude

import Data.Maybe (Maybe(..))
import Data.Nullable (notNull, null)
import Effect (Effect)
import Effect.Aff (finally, launchAff_)
import Effect.Class (liftEffect)
import Effect.Ref as Ref
import Effect.Uncurried (EffectFn1, EffectFn3, mkEffectFn1, runEffectFn3)
import Hono as Hono
import Hono.Streaming as SSE
import Rocksky.Context (Context)
import Rocksky.Lib.Aff (recoverWith)
import Rocksky.Lib.Env (env)
import Rocksky.Lib.Rest as Rest

foreign import subscribeImpl :: EffectFn3 String String (EffectFn1 String Unit) (Effect Unit)

app :: Context -> Effect Hono.App
app _ctx = do
  a <- Hono.new
  Hono.get a "/stream" \c -> case Hono.reqQuery c "did" of
    Nothing -> Rest.text c 400 "Missing did"
    Just "" -> Rest.text c 400 "Missing did"
    Just did -> liftEffect $ SSE.streamSSE c \stream -> do
      closed <- liftEffect (Ref.new false)
      let
        push json = launchAff_ (recoverWith unit (SSE.writeSSE stream { event: notNull "now-playing", id: null, data: json }))
      unsubscribe <- liftEffect (runEffectFn3 subscribeImpl ("http://127.0.0.1:" <> show env."PORT") did (mkEffectFn1 push))
      let
        close = do
          done <- Ref.read closed
          unless done do
            Ref.write true closed
            unsubscribe
        -- Keeps intermediary proxies from dropping an idle connection.
        heartbeat = do
          done <- liftEffect (Ref.read closed)
          unless done do
            SSE.sleep stream 25000
            stopped <- liftEffect (Ref.read closed)
            unless stopped do
              SSE.writeSSE stream { event: notNull "ping", id: null, data: "" }
              heartbeat
      liftEffect (SSE.onAbort stream close)
      finally (liftEffect close) (recoverWith unit heartbeat)
  pure a
