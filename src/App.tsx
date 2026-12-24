import { useSyncExternalStore } from "react";
import { EarScreen } from "./screens/EarScreen";
import { Home } from "./screens/Home";
import { Room } from "./screens/Room";

const listeners = new Set<() => void>();
window.addEventListener("popstate", () => listeners.forEach((l) => l()));

export function go(path: string) {
  history.pushState(null, "", path);
  listeners.forEach((l) => l());
  scrollTo(0, 0);
}

export function App() {
  const path = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => location.pathname,
  );
  const [, screen, code] = path.split("/");
  if (screen === "e" && code) return <EarScreen key={code} code={code.toUpperCase()} />;
  if (screen === "w" && code) return <Room key={code} code={code.toUpperCase()} />;
  return <Home />;
}
