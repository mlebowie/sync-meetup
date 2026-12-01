import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "@fontsource/open-sauce-one/600.css";
import "@fontsource/open-sauce-one/700.css";
import "./index.css";
import { captureSignupRef } from "./lib/signupRef";

// Keep ?ref= from the link someone arrived on (first one wins, for 30 days).
captureSignupRef(window.location.search);

createRoot(document.getElementById("root")!).render(<App />);
