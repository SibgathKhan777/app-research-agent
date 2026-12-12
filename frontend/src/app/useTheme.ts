import { useEffect } from "react";
import { useSession } from "../lib/store";

/** Keep <html data-theme> in step with the chosen theme, following the OS when the choice is "system". */
export function useTheme() {
  const pref = useSession((s) => s.theme);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme = pref === "system" ? (mq?.matches ? "dark" : "light") : pref;
    };
    apply();
    if (pref !== "system" || !mq) return;
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [pref]);
}
