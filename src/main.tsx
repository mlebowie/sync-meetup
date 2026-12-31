import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "@fontsource/open-sauce-one/600.css";
import "@fontsource/open-sauce-one/700.css";
import "./index.css";
import { captureSignupRef } from "./lib/signupRef";
import { captureInstallPrompt } from "./lib/install";
import { clearTestModeStorage } from "./lib/clearTestModeStorage";

// Keep ?ref= from the link someone arrived on (first one wins, for 30 days).
captureSignupRef(window.location.search);
// Keep Chrome's install prompt for the Install SYNC buttons (footer and profile).
captureInstallPrompt();
// Admin test mode is gone: free the space its sample chats and tags took on this device.
clearTestModeStorage();

createRoot(document.getElementById("root")!).render(<App />);
