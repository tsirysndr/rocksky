import { syncHomepageSession } from "../../shared/browser-session";
import { monitorBrowserSession } from "../../shared/browser-session-monitor";
import { API_URL } from "./consts";
import { handleError } from "../../shared/handle-lookup";
import { authUrl } from "../../shared/sign-in-url";
import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { BaseProvider, createLightTheme } from "baseui";
import { PLACEMENT, SnackbarProvider } from "baseui/snackbar";
import { ToasterContainer } from "baseui/toast/toaster";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import utc from "dayjs/plugin/utc";
import { createRoot } from "react-dom/client";
import { Client as Styletron } from "styletron-engine-monolithic";
import { Provider as StyletronProvider } from "styletron-react";
import App from "./App.tsx";
import { client } from "./api";
import { installAlbumArtFallback } from "./lib/albumArt";
import {
  handleSessionExpired,
  installSessionGuard,
  isPdsSessionExpired,
} from "./lib/sessionExpired";
import "./index.css";

dayjs.extend(relativeTime);
dayjs.extend(utc);

const primitives = { primaryFontFamily: "RockfordSansRegular" };
const theme = createLightTheme(primitives);
const engine = new Styletron();
installSessionGuard(client);
monitorBrowserSession(API_URL, handleSessionExpired);
installAlbumArtFallback();

// The SDK throws instead of going through axios, so react-query's caches are
// what catch that half: every `rocksky()` call site runs under a query or a
// mutation.
const onError = (error: unknown) => {
  if (isPdsSessionExpired(error)) handleSessionExpired();
};

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30000, retry: 1 } },
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError }),
});

if (location.pathname === "/loading") {
  // Older clients can still open a sign-in link using this path.
  const query = new URLSearchParams(location.search);
  const handle = query.get("handle");
  const gateway = new URL(`${API_URL.replace(/\/$/, "")}/login`, location.href);
  if (query.get("prompt") === "create") location.replace(authUrl(gateway.href));
  else if (handle && !handleError(handle))
    location.replace(authUrl(gateway.href, handle));
  else location.replace("/#sign-in");
} else if (!syncHomepageSession("app"))
  createRoot(document.getElementById("root")!).render(
    <QueryClientProvider client={queryClient}>
      <StyletronProvider value={engine}>
        <BaseProvider theme={theme}>
          <ToasterContainer placement={PLACEMENT.bottom}>
            <SnackbarProvider placement={PLACEMENT.bottom}>
              <App />
            </SnackbarProvider>
          </ToasterContainer>
        </BaseProvider>
      </StyletronProvider>
    </QueryClientProvider>,
  );
