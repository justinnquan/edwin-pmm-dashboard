/* ===========================================================================
   /components — APP SHELL / LAYOUT
   Rail + top bar (route title and subtitle), wrapping every routed page via
   <Outlet/>. On small screens the rail collapses to a scrollable top nav.
   Pages are lazy-loaded behind a Suspense fallback and an error boundary.

   v0.6.0: the five pages read the weekly sources and carry their own
   data-as-of chips and region switch, so the old global filter bar, the
   daily-engine methodology strip and the Leadership / Product Marketing
   toggle are gone.
=========================================================================== */
import { Suspense } from "react";
import { Outlet, useLocation, NavLink } from "react-router-dom";
import { useDataSource } from "../state/dataStore";
import { T } from "../theme/tokens";
import { Rail } from "./Rail";
import { NAV, navFor } from "./nav";
import { ErrorBoundary } from "./ErrorBoundary";
import { PageLoading } from "./states";
import { SourceToggle } from "./SourceToggle";
import { LiveGate } from "./LiveGate";
import { EdwinLogo } from "./EdwinLogo";

export function Layout() {
  const { pathname } = useLocation();
  const meta = navFor(pathname);
  const version = useDataSource((s) => s.version);
  const mode = useDataSource((s) => s.mode);
  const liveStatus = useDataSource((s) => s.live.status);
  // Live selected but no real data yet: nothing that describes the synthetic
  // source underneath may render. /data stays open, since Live is published there.
  const gated = mode === "live" && liveStatus !== "ready" && pathname !== "/data";

  return (
    <div
      className="flex"
      style={{ fontFamily: T.font, background: T.bg, minHeight: "100%", color: T.soft }}
    >
      <Rail />

      <main className="flex-1 min-w-0">
        {/* Mobile brand + nav (rail is hidden below lg) */}
        <div
          className="lg:hidden"
          style={{ background: T.surface, borderBottom: `1px solid ${T.border}` }}
        >
          <div className="px-4 pt-3 pb-1 flex items-center gap-2">
            <EdwinLogo height={20} />
            <span className="text-sm font-semibold" style={{ color: T.muted }}>
              Product Marketing
            </span>
          </div>
          <nav className="flex items-center gap-1 px-4 py-2 overflow-x-auto" aria-label="Sections">
            <SourceToggle compact />
            {NAV.map((n) => (
              <NavLink
                key={n.path}
                to={n.path}
                end={n.path === "/"}
                className="whitespace-nowrap rounded-md px-3 py-1 text-xs font-bold"
                style={({ isActive }) => ({
                  color: isActive ? T.blue : T.soft,
                  background: isActive ? T.blue100 : "transparent",
                  textDecoration: "none",
                })}
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Top bar */}
        <header
          className="px-4 sm:px-6 lg:px-10 pt-6 lg:pt-8 pb-5"
          style={{ background: T.bg, borderBottom: `1px solid ${T.border}` }}
        >
          <div className="min-w-0">
            <h1
              className="text-2xl lg:text-4xl font-bold"
              style={{ color: T.ink, letterSpacing: "-0.01em", lineHeight: 1.15, margin: 0 }}
            >
              {meta.title}
            </h1>
            <p className="mt-1.5 text-sm lg:text-base" style={{ color: T.muted }}>
              {meta.subtitle}
            </p>
          </div>
        </header>

        <div className="px-4 sm:px-6 lg:px-10 py-6 pb-16">
          {/* Keying on `version` remounts every page when the data source is
              swapped, discarding each page's useMemo cache wholesale. */}
          {gated ? (
            <LiveGate />
          ) : (
            <ErrorBoundary resetKey={`${pathname}:${version}`}>
              <Suspense fallback={<PageLoading />}>
                <Outlet key={version} />
              </Suspense>
            </ErrorBoundary>
          )}
        </div>
      </main>
    </div>
  );
}
