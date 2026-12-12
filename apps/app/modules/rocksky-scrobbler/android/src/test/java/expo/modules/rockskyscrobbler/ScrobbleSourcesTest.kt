package expo.modules.rockskyscrobbler

import org.junit.Assert.*
import org.junit.Test

class ScrobbleSourcesTest {
  @Test fun `new installs only scrobble the default players`() {
    val allowed = ScrobbleSources.migrate(emptySet(), null)
    assertEquals(ScrobbleSources.defaults, allowed)
    assertTrue("com.spotify.music" in allowed)
    assertFalse("com.maxmpz.audioplayer" in allowed)
  }
  @Test fun `existing installs keep the players they already scrobbled`() {
    val allowed = ScrobbleSources.migrate(setOf("com.maxmpz.audioplayer", "org.videolan.vlc"), setOf("org.videolan.vlc"))
    assertTrue("com.maxmpz.audioplayer" in allowed)
    assertFalse("org.videolan.vlc" in allowed)
    assertTrue(allowed.containsAll(ScrobbleSources.defaults - "org.videolan.vlc"))
  }
  @Test fun `a blocked default stays blocked after migration`() {
    assertFalse("com.spotify.music" in ScrobbleSources.migrate(emptySet(), setOf("com.spotify.music")))
  }
}
