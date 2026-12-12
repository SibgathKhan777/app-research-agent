import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ThemePref = "system" | "light" | "dark";

/** Client/session state only. Server data lives in TanStack Query, never here. */
type Session = {
  theme: ThemePref;
  apiKey: string;           // this service's own write key; stays in this browser
  reviewer: string;
  sidebarCollapsed: boolean;
  compare: string[];        // integration slugs picked for the comparison view (max 4)
  setTheme: (t: ThemePref) => void;
  setApiKey: (k: string) => void;
  setReviewer: (r: string) => void;
  toggleSidebar: () => void;
  toggleCompare: (slug: string) => void;
  clearCompare: () => void;
  setCompare: (slugs: string[]) => void;
};

export const MAX_COMPARE = 4;

export const useSession = create<Session>()(
  persist(
    (set) => ({
      theme: "system",
      apiKey: "",
      reviewer: "",
      sidebarCollapsed: false,
      compare: [],
      setTheme: (theme) => set({ theme }),
      setApiKey: (apiKey) => set({ apiKey: apiKey.trim() }),
      setReviewer: (reviewer) => set({ reviewer }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      toggleCompare: (slug) => set((s) => ({
        compare: s.compare.includes(slug) ? s.compare.filter((x) => x !== slug)
          : s.compare.length >= MAX_COMPARE ? s.compare : [...s.compare, slug],
      })),
      clearCompare: () => set({ compare: [] }),
      setCompare: (slugs) => set({ compare: slugs.slice(0, MAX_COMPARE) }),
    }),
    { name: "ri.session", version: 1 },
  ),
);

/** Read outside React (fetch helpers). */
export const session = () => useSession.getState();
