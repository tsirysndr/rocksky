module Rocksky.Scripts.Ticketmaster (main, markets, eligible, interleave) where

import Prelude
import Control.Promise (Promise, toAffE)
import Data.Array as Array
import Data.Either (Either(..))
import Data.Maybe (Maybe(..))
import Data.Traversable (traverse)
import Effect (Effect)
import Effect.Aff (Aff, attempt, finally, runAff_, throwError)
import Effect.Class (liftEffect)
import Effect.Console as Console
import Effect.Exception (error, message)
import Node.Process (exit')

foreign import countries :: Array String
foreign import data Listing :: Type

type Options = { publish :: Boolean, limit :: Int, market :: String }
type Match = { known :: Boolean, conflict :: Boolean, incomplete :: Boolean }
type Counts = { accepted :: Int, duplicates :: Int, excluded :: Int }

foreign import options :: Effect (Promise Options)
foreign import open :: Boolean -> Effect (Promise Unit)
foreign import close :: Effect (Promise Unit)
foreign import load :: String -> Effect (Promise (Array Listing))
foreign import prioritize :: Array Listing -> Array Listing
foreign import index :: Effect (Promise Unit)
foreign import inspect :: Listing -> Effect Match
foreign import submit :: Listing -> Boolean -> Int -> Effect (Promise String)

markets :: String -> Array String
markets selected = Array.filter (\code -> selected == "" || selected == code) countries

eligible :: Match -> Boolean
eligible info = not (info.known || info.conflict || info.incomplete)

interleave :: forall a. Array (Array a) -> Array a
interleave = Array.concat <<< Array.transpose

sweep :: Options -> Array Listing -> Int -> Counts -> Aff Counts
sweep opts rows i totals
  | totals.accepted >= opts.limit = pure totals
  | otherwise = case Array.index rows i of
      Nothing -> pure totals
      Just item -> do
        info <- liftEffect (inspect item)
        let next = sweep opts rows (i + 1)
        let skipped = totals { duplicates = totals.duplicates + 1 }
        if info.known then next skipped
        else if not (eligible info) then next (totals { excluded = totals.excluded + 1 })
        else do
          result <- toAffE (submit item opts.publish totals.accepted)
          case result of
            "accepted" -> next (totals { accepted = totals.accepted + 1 })
            "duplicate" -> next skipped
            "budget" -> liftEffect (Console.log "PDS daily budget reached") $> totals
            _ -> throwError (error "Unknown publication result")

loadMarket :: String -> Aff (Maybe (Array Listing))
loadMarket code = do
  result <- attempt (toAffE (load code))
  case result of
    Left e -> liftEffect (Console.error (code <> " " <> message e)) $> Nothing
    Right rows -> pure (Just rows)

run :: Aff Unit
run = do
  opts <- toAffE options
  toAffE (open opts.publish)
  let codes = markets opts.market
  feeds <- Array.catMaybes <$> traverse loadMarket codes
  when (Array.null feeds) (throwError (error "No complete Ticketmaster feeds"))
  toAffE index
  totals <- sweep opts (prioritize (interleave feeds)) 0 { accepted: 0, duplicates: 0, excluded: 0 }
  let mode = if opts.publish then "Published " else "Dry run "
  liftEffect (Console.log (mode <> show totals.accepted <> " events, " <> show totals.duplicates <> " duplicates, " <> show totals.excluded <> " excluded"))
  when (Array.length feeds /= Array.length codes) (throwError (error "Partial Ticketmaster run"))

main :: Effect Unit
main = runAff_ handle (finally (toAffE close) run)
  where
  handle (Left e) = Console.error (message e) *> exit' 1
  handle (Right _) = pure unit
