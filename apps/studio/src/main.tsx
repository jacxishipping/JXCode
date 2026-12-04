import { startNav } from "./nav.ts";
import { installEdgeSwipe, installLargeTitles } from "./ui/large-title.ts";
import { openByRoute, useAccount } from "./account/cloud.ts";
import { StrictMode } from "react";
import { MotionConfig } from "framer-motion";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { gcAssetBlobs } from "./assets.ts";
import { loadProjects } from "./state.ts";
import { handleOAuthCallback } from "./integrations/oauth.ts";
import { bootPlugins } from "./plugins/plugins.ts";
import { livePlayerId } from "./live/live.ts";
import { LivePlayer } from "./live/LivePlayer.tsx";
import { startCollab } from "./account/collab.ts";
import { handleAgentCallback } from "./agent/agent.ts";
installLargeTitles(); installEdgeSwipe();

startCollab();

// A sign-in popup coming back from an OAuth provider hands the code to the studio window and closes.
// v1.1m: a phone that scanned the studio's QR code opens <connect>/live/<id> and plays the project full screen.
const liveId = livePlayerId();
if (liveId) createRoot(document.getElementById("app")!).render(<StrictMode><LivePlayer id={liveId} /></StrictMode>);
else if (!handleOAuthCallback() && !handleAgentCallback()) {
  createRoot(document.getElementById("app")!).render(<StrictMode><MotionConfig reducedMotion="user" transition={{ type: "tween", duration: 0.16, ease: [0.2, 0, 0, 1] }}><App /></MotionConfig></StrictMode>); bootPlugins();
  // v2.5f every screen has an address: refresh / Back / Forward / shared links land where you were.
  startNav({ openCloud: openByRoute, view: () => useAccount.getState().view, setView: (view) => useAccount.setState({ view }), subscribeView: (fn) => { useAccount.subscribe(fn); } });
}

// Free space from files no project (or saved version) uses anymore. Never touches the open project's files.
if (!liveId) setTimeout(() => { void gcAssetBlobs(loadProjects().map((x) => x.project)); }, 4000);
