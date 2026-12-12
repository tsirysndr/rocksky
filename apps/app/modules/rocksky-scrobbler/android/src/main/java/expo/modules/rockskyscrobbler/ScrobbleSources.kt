package expo.modules.rockskyscrobbler

object ScrobbleSources {
  // Exact package matching: YouTube Music remains a supported music player.
  val excluded = setOf("com.google.android.youtube", "fm.atradio.app")

  // Other players stay off until the user enables them. Recognition apps are
  // listed so the separate recognition switch keeps working out of the box.
  val defaults = setOf(
    "com.spotify.music",
    "deezer.android.app",
    "com.google.android.apps.youtube.music",
    "com.aspiro.tidal",
    "com.apple.android.music",
    "com.shazam.android",
    "com.mrsep.musicrecognizer",
  ) + RecognitionParser.ambientPackages

  /** Installs that predate the allowlist keep every player they already scrobbled. */
  fun migrate(seen: Set<String>, blocked: Set<String>?): Set<String> =
    if (blocked == null && seen.isEmpty()) defaults else defaults + seen - blocked.orEmpty()
}
