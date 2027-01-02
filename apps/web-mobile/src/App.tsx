import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import DjConsoleScreen from "./components/DjConsole/DjConsoleScreen";
import GlobalCoverFlow from "./components/GlobalCoverFlow";
import MiniPlayer from "./components/MiniPlayer";
import AccessTokensPage from "./pages/access-tokens";
import AlbumPage from "./pages/album";
import ApiKeysPage from "./pages/apikeys";
import MirrorsPage from "./pages/mirrors";
import StoragePage from "./pages/storage";
import ArtistPage from "./pages/artist";
import Charts from "./pages/charts";
import Analytics from "./pages/analytics";
import { Events, Detail } from "./pages/Events";
import ExplorerPage from "./pages/explorer";
import HomePage from "./pages/home";
import SignIn from "./pages/SignIn";
import LibraryPage from "./pages/library";
import LibraryAlbumPage from "./pages/library/album";
import LibraryArtistPage from "./pages/library/artist";
import LibraryPlaylistPage from "./pages/library/playlist";
import UploadPage from "./pages/library/upload";
import Me from "./pages/me";
import NotificationsPage from "./pages/notifications";
import ProfilePage from "./pages/profile";
import Recommendations from "./pages/recommendations";
import Search from "./pages/search";
import PrivacyPage from "./pages/privacy";
import SongPage from "./pages/song";
import TosPage from "./pages/tos";
import ShoutEditor from "./pages/shout-editor";
import WrappedPage from "./pages/wrapped";
import SettingsAppearance from "./pages/settings/appearance";
import ThemeEditor from "./pages/settings/appearance/editor";
import { ThemeBoot } from "./components/ThemeBoot";

function HomeRoute() {
  const { hash } = useLocation();
  return hash === "#sign-in" ? <SignIn /> : <HomePage />;
}

function App() {
  return (
    <BrowserRouter>
      <ThemeBoot />
      <Routes>
        <Route path="/" element={<HomeRoute />} />
        <Route path="/charts" element={<Charts />} />
        <Route path="/analytics" element={<Analytics />} />
        <Route path="/events" element={<Events />} />
        <Route path="/p/:handle/e/:rkey" element={<Detail />} />
        <Route path="/explore" element={<ExplorerPage />} />
        {/* Recommendations is temporarily hidden. */}
        {false && (
          <Route path="/recommendations" element={<Recommendations />} />
        )}
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/wrapped" element={<WrappedPage />} />
        <Route path="/search" element={<Search />} />
        <Route path="/me" element={<Me />} />
        <Route path="/apikeys" element={<ApiKeysPage />} />
        <Route path="/access-tokens" element={<AccessTokensPage />} />
        <Route path="/storage" element={<StoragePage />} />
        <Route path="/settings/appearance" element={<SettingsAppearance />} />
        <Route path="/settings/appearance/editor" element={<ThemeEditor />} />
        <Route path="/mirrors" element={<MirrorsPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/library/upload" element={<UploadPage />} />
        <Route path="/library/album/:id" element={<LibraryAlbumPage />} />
        <Route path="/library/artist/:id" element={<LibraryArtistPage />} />
        <Route path="/library/playlist/:id" element={<LibraryPlaylistPage />} />
        <Route path="/:did/scrobble/:rkey" element={<SongPage />} />
        <Route path="/:did/song/:rkey" element={<SongPage />} />
        <Route path="/:did/artist/:rkey" element={<ArtistPage />} />
        <Route path="/:did/album/:rkey" element={<AlbumPage />} />
        <Route path="/profile/:did" element={<ProfilePage />} />
        <Route path="/shout-editor" element={<ShoutEditor />} />
        <Route path="/tos" element={<TosPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
      </Routes>
      <MiniPlayer />
      <GlobalCoverFlow />
      <DjConsoleScreen />
    </BrowserRouter>
  );
}

export default App;
