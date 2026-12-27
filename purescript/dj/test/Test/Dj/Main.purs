module Test.Dj.Main (main) where

import Prelude

import Data.Array (drop, length, nub, zip)
import Data.Foldable (all)
import Data.Maybe (Maybe(..))
import Data.Number (abs)
import Data.Tuple (Tuple(..))
import Effect (Effect)
import Effect.Aff (Aff)
import Effect.Class (liftEffect)
import Rocksky.Dj.Key (Key, camelot, keyDistance, keyName, parseKey)
import Rocksky.Dj.Programme (autoDjOrder, compatible, transitionCost)
import Rocksky.Dj.Tempo (syncPitch, tempoDistance)
import Rocksky.Dj.Transition (Mixable, atPhraseBoundary, planTransition, secondsToPhrase)
import Test.Spec (describe, it)
import Test.Spec.Assertions (fail, shouldEqual, shouldSatisfy)
import Test.Spec.Reporter.Console (consoleReporter)
import Test.Spec.Runner.Node (runSpecAndExitProcess)

near :: Number -> Number -> Aff Unit
near expected actual =
  when (abs (expected - actual) > 0.001) do
    fail ("expected " <> show expected <> ", got " <> show actual)

key :: String -> Maybe Key
key = parseKey

distance :: String -> String -> Int
distance a b = keyDistance (key a) (key b)

track :: String -> Number -> Mixable
track k bpm = { key: Just k, bpm: Just bpm }

main :: Effect Unit
main = runSpecAndExitProcess [ consoleReporter ] do
  describe "keys" do
    it "reads note names, accidentals and modes" do
      map camelot (key "Am") `shouldEqual` Just "8A"
      map camelot (key "C") `shouldEqual` Just "8B"
      map camelot (key "F#m") `shouldEqual` Just "11A"
      map camelot (key "Bb major") `shouldEqual` Just "6B"
      map camelot (key "ebm") `shouldEqual` Just "2A"
      map keyName (key "Db") `shouldEqual` Just "C#"
    it "reads Camelot codes" do
      map keyName (key "8A") `shouldEqual` Just "Am"
      map keyName (key "12b") `shouldEqual` Just "E"
      map keyName (key " 1A ") `shouldEqual` Just "G#m"
      key "13A" `shouldEqual` Nothing
      key "" `shouldEqual` Nothing
      key "H" `shouldEqual` Nothing

  describe "the Camelot wheel" do
    it "calls the same key a perfect match" do
      distance "8A" "8A" `shouldEqual` 0
      distance "Am" "8A" `shouldEqual` 0
    it "calls one step and the relative key safe" do
      distance "8A" "9A" `shouldEqual` 1
      distance "8A" "7A" `shouldEqual` 1
      distance "12B" "1B" `shouldEqual` 1
      distance "8A" "8B" `shouldEqual` 1
    it "calls the energy boost and the diagonal a stretch" do
      distance "8A" "10A" `shouldEqual` 2
      distance "8A" "6A" `shouldEqual` 2
      distance "8A" "9B" `shouldEqual` 2
      distance "8A" "7B" `shouldEqual` 2
    it "calls everything else a clash" do
      distance "8A" "11A" `shouldEqual` 3
      distance "8A" "3B" `shouldEqual` 3
      distance "8A" "10B" `shouldEqual` 3
    it "treats an unknown key as a stretch" do
      keyDistance (key "8A") Nothing `shouldEqual` 2
      keyDistance Nothing Nothing `shouldEqual` 2

  describe "tempo" do
    it "syncs across half and double time without a stretch" do
      near 0.0 (syncPitch 140.0 70.0)
      near 0.0 (syncPitch 64.0 128.0)
      near 6.6667 (syncPitch 128.0 60.0)
      near (-1.5625) (syncPitch 126.0 128.0)
    it "measures the gap after choosing the nearest multiple" do
      near 0.0 (tempoDistance (Just 140.0) (Just 70.0))
      near 0.015625 (tempoDistance (Just 126.0) (Just 128.0))
      near 0.08 (tempoDistance Nothing (Just 128.0))

  describe "transitions" do
    it "blends long with a bass swap when key and tempo agree" do
      planTransition (track "Am" 126.0) (track "Em" 128.0) 60.0
        `shouldEqual` { seconds: 24.0, sync: true, bassSwap: true }
    it "fades shorter, still in sync, when only the tempo agrees" do
      planTransition (track "Am" 126.0) (track "F#m" 128.0) 60.0
        `shouldEqual` { seconds: 12.0, sync: true, bassSwap: false }
    it "will not stretch a track more than six percent to sync it" do
      (planTransition (track "Am" 126.0) (track "Am" 136.0) 60.0).sync `shouldEqual` false
      (planTransition (track "Am" 126.0) (track "Am" 133.0) 60.0).sync `shouldEqual` true
    it "syncs a half-time track at its own speed" do
      planTransition (track "Am" 140.0) (track "Am" 70.0) 60.0
        `shouldEqual` { seconds: 24.0, sync: true, bassSwap: true }
    it "never plans more than the time left and never under two seconds" do
      (planTransition (track "Am" 126.0) (track "Am" 126.0) 10.0).seconds `shouldEqual` 10.0
      (planTransition (track "Am" 126.0) (track "Am" 126.0) 0.0).seconds `shouldEqual` 2.0
    it "knows where the 16-beat phrase lines fall" do
      let beat = 60.0 / 120.0
      atPhraseBoundary (0.25 + 16.0 * beat) (Just 120.0) 0.25 `shouldEqual` true
      atPhraseBoundary (0.25 + 16.0 * beat + 0.1) (Just 120.0) 0.25 `shouldEqual` true
      atPhraseBoundary (0.25 + 8.0 * beat) (Just 120.0) 0.25 `shouldEqual` false
      near (8.0 * beat) (secondsToPhrase (0.25 + 8.0 * beat) (Just 120.0) 0.25)
      atPhraseBoundary 5.0 Nothing 0.0 `shouldEqual` true

  describe "the programme" do
    it "calls a transition compatible only when tempo and key both fit" do
      compatible (track "8A" 126.0) (track "9A" 130.0) `shouldEqual` true
      compatible (track "8A" 126.0) (track "8B" 63.0) `shouldEqual` true
      compatible (track "8A" 126.0) (track "10A" 126.0) `shouldEqual` false
      compatible (track "8A" 126.0) (track "8A" 136.0) `shouldEqual` false
      compatible { key: Nothing, bpm: Just 126.0 } (track "8A" 126.0) `shouldEqual` false
    it "prices a clash far above a smooth move" do
      transitionCost (track "8A" 126.0) (track "8A" 126.0) `shouldEqual` 0.0
      transitionCost (track "8A" 126.0) (track "3B" 150.0) `shouldSatisfy` (_ > 4.0)
    it "follows compatible tracks before anything else and keeps every track" do
      let
        tracks =
          [ track "8A" 126.0 -- start
          , track "3B" 150.0 -- the odd one out
          , track "9A" 128.0
          , track "8B" 125.0
          , track "9B" 127.0
          ]
      ordered <- liftEffect (autoDjOrder identity tracks (Just 0) (pure 0.0))
      length ordered `shouldEqual` 5
      length (nub (map _.key ordered)) `shouldEqual` 5
      -- Four compatible moves (8B is the relative, 9B one step on, 9A its
      -- relative) and the clash last.
      map _.key ordered `shouldEqual` map Just [ "8A", "8B", "9B", "9A", "3B" ]
    it "leaves two tracks alone" do
      let tracks = [ track "8A" 126.0, track "3B" 150.0 ]
      ordered <- liftEffect (autoDjOrder identity tracks Nothing (pure 0.5))
      ordered `shouldEqual` tracks
    it "when forced to cut, picks the track that opens the longest smooth run" do
      let
        tracks =
          [ track "8A" 126.0 -- start, clashes with everything that follows
          , track "3B" 150.0 -- alone
          , track "1A" 100.0 -- one of a compatible trio
          , track "2A" 101.0
          , track "1B" 99.0
          ]
      ordered <- liftEffect (autoDjOrder identity tracks (Just 0) (pure 0.0))
      map _.key ordered `shouldSatisfy` \keys ->
        case keys of
          [ Just "8A", Just second, _, _, Just lastKey ] -> second /= "3B" && lastKey == "3B"
          _ -> false
    it "yields a different but still mixable order on another dice roll" do
      let
        tracks =
          [ track "8A" 126.0, track "9A" 128.0, track "8B" 125.0, track "9B" 127.0, track "9A" 124.0 ]
      a <- liftEffect (autoDjOrder identity tracks (Just 0) (pure 0.0))
      b <- liftEffect (autoDjOrder identity tracks (Just 0) (pure 0.99))
      length a `shouldEqual` 5
      length b `shouldEqual` 5
      all (\(Tuple x y) -> transitionCost x y < 3.0) (zip a (drop 1 a)) `shouldEqual` true
      all (\(Tuple x y) -> transitionCost x y < 3.0) (zip b (drop 1 b)) `shouldEqual` true
