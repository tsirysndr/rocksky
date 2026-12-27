-- | How two tracks should be mixed, decided the way a DJ would: a long
-- | blend with the bass handed over halfway when key and tempo agree, a
-- | shorter synced fade when only the tempo does, and a quick cut when they
-- | clash, since stretching a track to force a sync sounds worse than a
-- | clean cut.
module Rocksky.Dj.Transition
  ( Mixable
  , Plan
  , phraseBeats
  , planTransition
  , atPhraseBoundary
  , secondsToPhrase
  ) where

import Prelude

import Data.Int (toNumber)
import Data.Maybe (Maybe(..))
import Data.Number (abs, floor)
import Rocksky.Dj.Key (keyDistance, parseKey)
import Rocksky.Dj.Tempo (autoSyncMax, beatLength, syncPitch)

type Mixable = { key :: Maybe String, bpm :: Maybe Number }

type Plan = { seconds :: Number, sync :: Boolean, bassSwap :: Boolean }

phraseBeats :: Int
phraseBeats = 16

planTransition :: Mixable -> Mixable -> Number -> Plan
planTransition from to maxSeconds =
  let
    key = keyDistance (parseKey =<< from.key) (parseKey =<< to.key)
    sync = case from.bpm, to.bpm of
      Just f, Just t -> f > 0.0 && t > 0.0 && abs (syncPitch f t) <= autoSyncMax * 100.0
      _, _ -> false
    blend = sync && key <= 1
    wanted = if blend then 24.0 else if sync then 12.0 else 6.0
  in
    { seconds: max 2.0 (min maxSeconds wanted), sync, bassSwap: blend }

-- | Beats into the current 16-beat phrase, always in [0, 16).
intoPhrase :: Number -> Number -> Number -> Number
intoPhrase seconds bpm beatOffset =
  let
    beats = (seconds - beatOffset) / beatLength bpm
    phrase = toNumber phraseBeats
  in
    beats - phrase * floor (beats / phrase)

-- | True within half a beat after a 16-beat phrase line of the track's grid.
atPhraseBoundary :: Number -> Maybe Number -> Number -> Boolean
atPhraseBoundary _ Nothing _ = true
atPhraseBoundary seconds (Just bpm) beatOffset = intoPhrase seconds bpm beatOffset < 0.5

-- | Seconds until the next phrase line, so a mix can wait for it when there is time.
secondsToPhrase :: Number -> Maybe Number -> Number -> Number
secondsToPhrase _ Nothing _ = 0.0
secondsToPhrase seconds (Just bpm) beatOffset =
  (toNumber phraseBeats - intoPhrase seconds bpm beatOffset) * beatLength bpm
