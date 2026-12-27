-- | Tempo matching: how far two tempos sit apart once half and double time
-- | are allowed, and the pitch that brings one onto the other.
module Rocksky.Dj.Tempo
  ( autoSyncMax
  , syncPitch
  , tempoDistance
  , beatLength
  ) where

import Prelude

import Data.Foldable (foldl)
import Data.Maybe (Maybe(..))
import Data.Number (abs, infinity)

-- | The most Auto DJ stretches a track to sync it, as a fraction of its tempo.
autoSyncMax :: Number
autoSyncMax = 0.06

-- | The pitch, in percent, that puts a track of `mine` BPM on `target` BPM
-- | or on its half or double, whichever needs the smaller stretch: a 70 BPM
-- | track sits under a 140 BPM one at its own speed, not at twice it.
syncPitch :: Number -> Number -> Number
syncPitch target mine
  | target <= 0.0 || mine <= 0.0 = 0.0
  | otherwise = foldl pick infinity [ 0.5, 1.0, 2.0 ]
      where
      pick best m =
        let
          pitch = (target * m / mine - 1.0) * 100.0
        in
          if abs pitch < abs best then pitch else best

-- | Relative tempo gap after choosing the closest of half, same and double
-- | time. An unknown tempo sits just outside the Auto DJ sync range.
tempoDistance :: Maybe Number -> Maybe Number -> Number
tempoDistance (Just a) (Just b)
  | a > 0.0 && b > 0.0 = abs (syncPitch a b) / 100.0
tempoDistance _ _ = 0.08

beatLength :: Number -> Number
beatLength bpm = 60.0 / bpm
