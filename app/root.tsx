import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";

import type { Route } from "./+types/root";
import { ErrorPage } from "~/components/error-page";
import { WebGLInitializationError } from "~/editor/render/webgl-render-context";
import stylesheet from "./styles/tailwind.css?url";
import {
  analyticsBeforeSendScript,
  analyticsDomains,
  analyticsEnabled,
  analyticsPlatform,
  analyticsScriptUrl,
  analyticsWebsiteId,
} from "./analytics";

export const links: Route.LinksFunction = () => [
  {
    rel: "preload",
    href: "/fonts/inter-latin.woff2",
    as: "font",
    type: "font/woff2",
    crossOrigin: "anonymous",
  },
  { rel: "icon", href: "/favicon.ico", sizes: "any" },
  { rel: "manifest", href: "/site.webmanifest" },
  { rel: "stylesheet", href: stylesheet },
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
        {analyticsEnabled && (
          <>
            <script>{analyticsBeforeSendScript}</script>
            <script
              async={analyticsPlatform === "desktop"}
              defer={analyticsPlatform === "web"}
              src={analyticsScriptUrl}
              data-website-id={analyticsWebsiteId}
              data-domains={analyticsDomains}
              data-tag={analyticsPlatform}
              data-exclude-search="true"
              data-exclude-hash="true"
              data-before-send="bearEditorAnalyticsBeforeSend"
            />
          </>
        )}
      </head>
      <body
        className="relative isolate bg-ground text-primary"
        suppressHydrationWarning
      >
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const routeError = isRouteErrorResponse(error) ? error : undefined;
  if (routeError?.status === 404) {
    return <ErrorPage heading="Page not found" openEditor />;
  }

  const rendererError = error instanceof WebGLInitializationError;
  const heading = rendererError
    ? "Couldn’t start the renderer"
    : "Something went wrong";
  const description = rendererError
    ? import.meta.env.VITE_BEAR_DESKTOP === "1"
      ? "Bear Editor requires WebGL 2. Try updating your graphics driver, then restart the app."
      : "Bear Editor requires WebGL 2. Try enabling hardware acceleration or updating your browser."
    : "Trying again reloads the editor. Unsaved changes may be lost.";

  const diagnostics = import.meta.env.DEV
    ? error instanceof Error
      ? [
          error.stack ?? error.message,
          error.cause instanceof Error ? error.cause.stack : undefined,
        ]
          .filter(Boolean)
          .join("\n\n")
      : routeError
        ? `${routeError.status} ${routeError.statusText}`
        : undefined
    : undefined;

  return (
    <ErrorPage
      heading={heading}
      description={description}
      onRetry={() => window.location.reload()}
      diagnostics={
        diagnostics && (
          <details className="mt-6 min-w-0 text-left text-xs text-secondary">
            <summary className="cursor-pointer">Error details</summary>
            <pre className="mt-2 max-h-48 overflow-auto">
              <code>{diagnostics}</code>
            </pre>
          </details>
        )
      }
    />
  );
}
