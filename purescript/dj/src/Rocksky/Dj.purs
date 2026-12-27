-- | The JavaScript face of the library: plain functions over plain values
-- | (null for a missing key or tempo, records as objects, arrays as arrays)
-- | so web and desktop call the bundle without knowing PureScript.
module Rocksky.Dj
  ( module Rocksky.Dj.Key
  , module Rocksky.Dj.Tempo
  , module Rocksky.Dj.Transition
  , module Rocksky.Dj.Programme
  , parseKey
  , keyDistance
  , syncPitch
  , tempoDistance
  , planTransition
  , atPhraseBoundary
  , secondsToPhrase
  , transitionCost
  , compatible
  , autoDjOrder
  ) where

import Prelude

import Data.Function.Uncurried (Fn2, Fn3, mkFn2, mkFn3)
import Data.Nullable (Nullable, toMaybe, toNullable)
import Effect (Effect)
import Effect.Uncurried (EffectFn3, mkEffectFn3)
import Rocksky.Dj.Key (Key, camelot, keyName, wheelPosition)
import Rocksky.Dj.Key as Key
import Rocksky.Dj.Programme (nearEnough)
import Rocksky.Dj.Programme as Programme
import Rocksky.Dj.Tempo (autoSyncMax, beatLength)
import Rocksky.Dj.Tempo as Tempo
import Rocksky.Dj.Transition (Mixable, Plan, phraseBeats)
import Rocksky.Dj.Transition as Transition

type JsMixable r = { key :: Nullable String, bpm :: Nullable Number | r }

mixable :: forall r. JsMixable r -> Mixable
mixable t = { key: toMaybe t.key, bpm: toMaybe t.bpm }

parseKey :: Nullable String -> Nullable Key
parseKey value = toNullable (toMaybe value >>= Key.parseKey)

keyDistance :: Fn2 (Nullable Key) (Nullable Key) Int
keyDistance = mkFn2 \a b -> Key.keyDistance (toMaybe a) (toMaybe b)

syncPitch :: Fn2 Number Number Number
syncPitch = mkFn2 Tempo.syncPitch

tempoDistance :: Fn2 (Nullable Number) (Nullable Number) Number
tempoDistance = mkFn2 \a b -> Tempo.tempoDistance (toMaybe a) (toMaybe b)

planTransition :: forall r s. Fn3 (JsMixable r) (JsMixable s) Number Plan
planTransition = mkFn3 \from to maxSeconds -> Transition.planTransition (mixable from) (mixable to) maxSeconds

atPhraseBoundary :: Fn3 Number (Nullable Number) Number Boolean
atPhraseBoundary = mkFn3 \seconds bpm offset -> Transition.atPhraseBoundary seconds (toMaybe bpm) offset

secondsToPhrase :: Fn3 Number (Nullable Number) Number Number
secondsToPhrase = mkFn3 \seconds bpm offset -> Transition.secondsToPhrase seconds (toMaybe bpm) offset

transitionCost :: forall r s. Fn2 (JsMixable r) (JsMixable s) Number
transitionCost = mkFn2 \from to -> Programme.transitionCost (mixable from) (mixable to)

compatible :: forall r s. Fn2 (JsMixable r) (JsMixable s) Boolean
compatible = mkFn2 \from to -> Programme.compatible (mixable from) (mixable to)

autoDjOrder :: forall r. EffectFn3 (Array (JsMixable r)) (Nullable Int) (Effect Number) (Array (JsMixable r))
autoDjOrder = mkEffectFn3 \tracks start random -> Programme.autoDjOrder mixable tracks (toMaybe start) random
