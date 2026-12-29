module Rocksky.Xrpc.Groups.Theme (register) where

import Prelude

import Effect (Effect)
import Rocksky.Context (Context)
import Rocksky.Lexicon (Server)
import Rocksky.Xrpc.App.Rocksky.Theme.GetThemeSettings as GetThemeSettings
import Rocksky.Xrpc.App.Rocksky.Theme.PutThemeSettings as PutThemeSettings

register :: Server -> Context -> Effect Unit
register server ctx = do
  GetThemeSettings.register server ctx
  PutThemeSettings.register server ctx
