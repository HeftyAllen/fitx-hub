import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { ThemeProvider } from "./contexts/ThemeContext";
import ErrorBoundary from "./components/ErrorBoundary";

import { returnFromPaystack } from "./lib/payments";

const root = document.getElementById("root");

if (!root) throw new Error("App root was not found");

returnFromPaystack();
createRoot(root).render(
  <ErrorBoundary>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </ErrorBoundary>
);

import { registerOfflineShell } from "./lib/offline/register";
import { previewing } from "./lib/preview";
import { watchForErrors } from "./lib/activity";
// The brand studio's preview is only for looking at: nothing in it can be pressed or typed in.
if (previewing) root.inert = true;
else { watchForErrors(); void registerOfflineShell(); }
