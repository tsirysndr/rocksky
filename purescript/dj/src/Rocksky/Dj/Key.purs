-- | Musical keys as the analysis stores them (`D`, `F#m`, or Camelot `8A`)
-- | and how far apart two of them sit on the Camelot wheel.
module Rocksky.Dj.Key
  ( Key
  , parseKey
  , keyName
  , wheelPosition
  , camelot
  , keyDistance
  ) where

import Prelude

import Data.Array (elemIndex, index)
import Data.Int as Int
import Data.Maybe (Maybe(..), fromMaybe)
import Data.String (toLower, toUpper, trim)
import Data.String as String
import Data.String.CodeUnits (charAt, drop, take)

type Key = { root :: Int, isMajor :: Boolean }

names :: Array String
names = [ "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B" ]

-- | The Camelot number of each major root: C is 8B, G is 9B, and so on
-- | round the circle of fifths.
fifths :: Array Int
fifths = [ 8, 3, 10, 5, 12, 7, 2, 9, 4, 11, 6, 1 ]

letterRoot :: Char -> Maybe Int
letterRoot = case _ of
  'C' -> Just 0
  'D' -> Just 2
  'E' -> Just 4
  'F' -> Just 5
  'G' -> Just 7
  'A' -> Just 9
  'B' -> Just 11
  _ -> Nothing

parseKey :: String -> Maybe Key
parseKey value =
  let
    text = trim value
  in
    if text == "" then Nothing
    else case parseCamelot text of
      Just key -> Just key
      Nothing -> parseName text

parseCamelot :: String -> Maybe Key
parseCamelot text = do
  let upper = toUpper text
  let len = String.length upper
  letter <- charAt (len - 1) upper
  isMajor <- case letter of
    'B' -> Just true
    'A' -> Just false
    _ -> Nothing
  position <- Int.fromString (trim (take (len - 1) upper))
  major <- elemIndex position fifths
  pure { root: if isMajor then major else (major + 9) `mod` 12, isMajor }

parseName :: String -> Maybe Key
parseName text = do
  first <- charAt 0 (toUpper (take 1 text))
  letter <- letterRoot first
  let rest = drop 1 text
  let
    accidental = case charAt 0 rest of
      Just c | c == '#' || c == '♯' -> { root: (letter + 1) `mod` 12, mode: drop 1 rest }
      Just c | c == 'b' || c == '♭' -> { root: (letter + 11) `mod` 12, mode: drop 1 rest }
      _ -> { root: letter, mode: rest }
  case toLower (trim accidental.mode) of
    "" -> Just { root: accidental.root, isMajor: true }
    "maj" -> Just { root: accidental.root, isMajor: true }
    "major" -> Just { root: accidental.root, isMajor: true }
    "m" -> Just { root: accidental.root, isMajor: false }
    "min" -> Just { root: accidental.root, isMajor: false }
    "minor" -> Just { root: accidental.root, isMajor: false }
    _ -> Nothing

keyName :: Key -> String
keyName key = fromMaybe "?" (index names (key.root `mod` 12)) <> (if key.isMajor then "" else "m")

wheelPosition :: Key -> Int
wheelPosition key = fromMaybe 0 (index fifths ((if key.isMajor then key.root else key.root + 3) `mod` 12))

camelot :: Key -> String
camelot key = show (wheelPosition key) <> (if key.isMajor then "B" else "A")

-- | How well two keys mix, by the Camelot rules:
-- |
-- | * 0: the same key.
-- | * 1: a safe move. One step round the wheel in the same mode (8A to 9A),
-- |   or the relative major or minor (8A to 8B).
-- | * 2: a stretch a DJ makes on purpose. Two steps in the same mode, the
-- |   "energy boost" (8A to 10A), or one step together with a change of
-- |   mode (8A to 9B).
-- | * 3: a clash.
-- |
-- | An unknown key counts as a stretch: nothing argues for it or against it.
keyDistance :: Maybe Key -> Maybe Key -> Int
keyDistance (Just a) (Just b) =
  let
    pa = wheelPosition a
    pb = wheelPosition b
    around = min ((pa - pb + 12) `mod` 12) ((pb - pa + 12) `mod` 12)
  in
    if a.isMajor == b.isMajor then
      case around of
        0 -> 0
        1 -> 1
        2 -> 2
        _ -> 3
    else
      case around of
        0 -> 1
        1 -> 2
        _ -> 3
keyDistance _ _ = 2
