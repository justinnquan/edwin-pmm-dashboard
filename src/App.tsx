import { lazy } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Layout } from "./components/Layout";

/* Route-level code-splitting: each page loads on demand behind the Layout's
   Suspense fallback, keeping the initial chunk lean. */
const Overview = lazy(() => import("./pages/Overview"));
const Campaigns = lazy(() => import("./pages/Campaigns"));
const Boards = lazy(() => import("./pages/Boards"));
const Subjects = lazy(() => import("./pages/Subjects"));
const DataImport = lazy(() => import("./pages/DataImport"));

/** v0.5.0 paths, sent to the page that replaced them so old links still land. */
const REDIRECTS: [string, string][] = [
  ["/executive", "/"],
  ["/adoption", "/"],
  ["/marketing", "/campaigns"],
  ["/campaign", "/campaigns"],
  ["/campaign/:id", "/campaigns"],
  ["/timeline", "/campaigns"],
  ["/calendar", "/campaigns"],
  ["/segments", "/subjects"],
];

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Overview />} />
          <Route path="/campaigns" element={<Campaigns />} />
          <Route path="/campaigns/:id" element={<Campaigns />} />
          <Route path="/boards" element={<Boards />} />
          <Route path="/subjects" element={<Subjects />} />
          <Route path="/data" element={<DataImport />} />
          {REDIRECTS.map(([from, to]) => (
            <Route key={from} path={from} element={<Navigate to={to} replace />} />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
