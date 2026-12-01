import { createRoot } from "react-dom/client";
import { getUserPreferences, setUserPreferences } from "tldraw";

import { App } from "./App";

// The others see this name on the cursor, and the agent reads it to know who asked. ?user= sets it, else the name
// saved from a previous visit, else the browser asks once
const name = new URLSearchParams(location.search).get("user") ?? getUserPreferences().name ?? prompt("¿Cómo te llamás?");

if (name != null && name.trim() !== "") {
	setUserPreferences({ ...getUserPreferences(), name: name.trim() });
}

createRoot(document.getElementById("root")!).render(<App />);
