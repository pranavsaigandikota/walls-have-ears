import "@fontsource/caprasimo";
import "@fontsource-variable/hanken-grotesk";
import * as Sentry from "@sentry/react";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

// Errors only. No recordings, no words, nothing about who you are.
Sentry.init({
  dsn: import.meta.env.VITE_SENTRY_DSN,
  enabled: Boolean(import.meta.env.VITE_SENTRY_DSN),
  dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false, stackFrameVariables: false },
  beforeBreadcrumb: () => null,
  beforeSend(event) {
    // Addresses contain room codes.
    delete event.request;
    return event;
  },
});

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL);

createRoot(document.getElementById("root")!).render(
  <Sentry.ErrorBoundary
    fallback={
      <p className="crash">
        Something broke that wasn't the wall. <a href="/">Start again</a>
      </p>
    }
  >
    <ConvexProvider client={convex}>
      <App />
    </ConvexProvider>
  </Sentry.ErrorBoundary>,
);
