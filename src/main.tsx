import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { readImport } from "./data/file/persist";
import { buildInput } from "./data/file/input";
import { useDataSource } from "./state/dataStore";

/* Restore an unpublished preview from this tab's session before the first
   render. sessionStorage is synchronous, so this costs a re-parse and no async
   boot. Any failure falls through silently — a corrupt stored payload must
   never stop the app from starting.

   Without a preview, the dashboard shows Live. It is fetched after the first
   render; until it lands, the Layout's gate stands in for every page so the
   synthetic placeholder is never shown. */
let restored = false;
const stored = readImport();
if (stored) {
  try {
    const report = buildInput(stored);
    if (report.usable && report.sources.length) {
      useDataSource.getState().preview(report.sources);
      restored = true;
    }
  } catch {
    /* keep the synthetic default */
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

if (!restored) void useDataSource.getState().toLive();
