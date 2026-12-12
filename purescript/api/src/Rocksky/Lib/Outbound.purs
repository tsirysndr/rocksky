-- | Outbound HTTP tuning shared by every entrypoint: one undici agent that
-- | keeps connections to PDSes warm and caches DNS answers.
module Rocksky.Lib.Outbound (installOutboundAgent) where

import Prelude

import Effect (Effect)

-- | Makes every `fetch` in the process reuse connections and cached DNS.
foreign import installOutboundAgent :: Effect Unit
