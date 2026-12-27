-- | Ordering a set of tracks the way a DJ plans a set: each track is
-- | followed by one it mixes into cleanly, judged on the Camelot wheel and
-- | on how far the tempos sit apart with half and double time allowed.
module Rocksky.Dj.Programme
  ( nearEnough
  , transitionCost
  , compatible
  , autoDjOrder
  ) where

import Prelude

import Data.Array (deleteAt, filter, index, last, length, mapWithIndex, null, sortBy)
import Data.Foldable (minimum)
import Data.Int (floor, toNumber)
import Data.Maybe (Maybe(..), fromMaybe)
import Data.Tuple (Tuple(..))
import Effect (Effect)
import Rocksky.Dj.Key (keyDistance, parseKey)
import Rocksky.Dj.Tempo (autoSyncMax, tempoDistance)
import Rocksky.Dj.Transition (Mixable)

-- | Transitions this close to the best one are all good: pick among them.
nearEnough :: Number
nearEnough = 0.6

transitionCost :: Mixable -> Mixable -> Number
transitionCost from to =
  toNumber (keyDistance (parseKey =<< from.key) (parseKey =<< to.key))
    + tempoDistance from.bpm to.bpm * 10.0

-- | A transition Auto DJ is happy to programme: the tempos within the sync
-- | range and the keys the same, neighbours or relatives.
compatible :: Mixable -> Mixable -> Boolean
compatible from to = tempoOk from to && keyDistance (parseKey =<< from.key) (parseKey =<< to.key) <= 1

tempoOk :: Mixable -> Mixable -> Boolean
tempoOk from to = tempoDistance from.bpm to.bpm <= autoSyncMax

-- | How willing Auto DJ is to follow `from` with `to`: 0 when compatible,
-- | 1 when only the tempo fits, 2 when the mix would have to be a cut.
tier :: Mixable -> Mixable -> Int
tier from to
  | compatible from to = 0
  | tempoOk from to = 1
  | otherwise = 2

type Scored = { k :: Int, cost :: Number, tier :: Int }

-- | Nearest-neighbour ordering with a dice roll. The set starts on `start`
-- | (or a random track) and at each step continues with a compatible track,
-- | chosen at random among those about as good as the best. Only when no
-- | compatible track is left does it settle for a tempo match, and only
-- | when none of those is left does it accept a cut, picking the track that
-- | opens the longest smooth run through what remains. Every track is kept.
autoDjOrder
  :: forall a
   . (a -> Mixable)
  -> Array a
  -> Maybe Int
  -> Effect Number
  -> Effect (Array a)
autoDjOrder mixable tracks start random
  | length tracks < 3 = pure tracks
  | otherwise =
      do
        r <- random
        let n = length tracks
        let
          first = case start of
            Just i -> clamp 0 (n - 1) i
            Nothing -> clamp 0 (n - 1) (floor (r * toNumber n))
        case index tracks first, deleteAt first tracks of
          Just head, Just rest -> go [ head ] rest
          _, _ -> pure tracks
      where
      go ordered remaining
        | null remaining = pure ordered
        | otherwise = case last ordered of
            Nothing -> pure ordered
            Just current -> do
              let
                scored = mapWithIndex
                  (\k t -> { k, cost: transitionCost (mixable current) (mixable t), tier: tier (mixable current) (mixable t) })
                  remaining
                bestTier = fromMaybe 2 (minimum (map _.tier scored))
                candidates = filter (\s -> s.tier == bestTier) scored
              pick <-
                if bestTier == 2 then pure (bridge remaining candidates)
                else do
                  let best = fromMaybe 0.0 (minimum (map _.cost candidates))
                  let near = sortBy (comparing _.cost) (filter (\s -> s.cost <= best + nearEnough) candidates)
                  r <- random
                  pure (map _.k (index near (clamp 0 (length near - 1) (floor (r * toNumber (length near))))))
              case pick >>= \k -> (\t rest -> { t, rest }) <$> index remaining k <*> deleteAt k remaining of
                Just { t, rest } -> go (ordered <> [ t ]) rest
                Nothing -> pure ordered

      -- The track with the most compatible partners among the rest, so the set
      -- gets back onto a smooth run as soon as it can; ties go to the cheaper cut.
      bridge remaining candidates =
        let
          partners s = case index remaining s.k of
            Nothing -> 0
            Just chosen -> length
              ( filter (\(Tuple k t) -> k /= s.k && compatible (mixable chosen) (mixable t))
                  (mapWithIndex Tuple remaining)
              )
          better x y = case compare (partners y) (partners x) of
            EQ -> compare x.cost y.cost
            other -> other
        in
          map _.k (index (sortBy better candidates) 0)
