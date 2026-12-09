import { useEffect, useState } from "react";
import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import { QUEUE_CHANGED } from "./components/ReviewControls";
import { api, settings } from "./lib/api";
import { useAsync } from "./lib/useAsync";
import AppDetail from "./pages/AppDetail";
import Apps from "./pages/Apps";
import Metrics from "./pages/Metrics";
import ReviewQueue from "./pages/ReviewQueue";

function Settings() {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(settings.apiKey);
  const [who, setWho] = useState(settings.reviewer);
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="text-sm text-slate-600 hover:text-slate-900">Settings</button>
      {open && (
        <div className="absolute right-0 z-10 mt-2 w-72 space-y-2 rounded-lg border bg-white p-3 text-sm shadow-lg">
          <label className="flex flex-col">Your name (recorded on reviews)
            <input aria-label="Your name" className="rounded border p-1.5" value={who} onChange={(e) => { setWho(e.target.value); settings.reviewer = e.target.value; }} />
          </label>
          <label className="flex flex-col">API key (needed to review or start research)
            <input aria-label="API key" type="password" className="rounded border p-1.5" value={key} onChange={(e) => { setKey(e.target.value); settings.apiKey = e.target.value; }} />
          </label>
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500">Stored in this browser only.</p>
            <button onClick={() => setOpen(false)} className="rounded bg-slate-900 px-2 py-1 text-xs text-white">Done</button>
          </div>
        </div>
      )}
    </div>
  );
}

function QueueLink() {
  const { pathname } = useLocation();
  const { data, reload } = useAsync(() => api.queue(), [pathname]);
  useEffect(() => {
    window.addEventListener(QUEUE_CHANGED, reload);
    return () => window.removeEventListener(QUEUE_CHANGED, reload);
  }, [reload]);
  const link = ({ isActive }: { isActive: boolean }) => `rounded px-3 py-1.5 text-sm ${isActive ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-200"}`;
  return (
    <NavLink to="/review" className={link}>
      Review queue{data ? <span className="ml-1.5 rounded-full bg-amber-200 px-1.5 text-xs text-amber-900">{data.length}</span> : null}
    </NavLink>
  );
}

export default function App() {
  const link = ({ isActive }: { isActive: boolean }) => `rounded px-3 py-1.5 text-sm ${isActive ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-200"}`;
  return (
    <div className="min-h-screen">
      <header className="border-b bg-white">
        <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 gap-y-1 p-3">
          <span className="mr-2 w-full font-semibold sm:mr-4 sm:w-auto">App research</span>
          <NavLink to="/" end className={link}>Apps</NavLink>
          <QueueLink />
          <NavLink to="/metrics" className={link}>Evaluation</NavLink>
          <div className="ml-auto"><Settings /></div>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl p-4">
        <Routes>
          <Route path="/" element={<Apps />} />
          <Route path="/apps/:slug" element={<AppDetail />} />
          <Route path="/review" element={<ReviewQueue />} />
          <Route path="/metrics" element={<Metrics />} />
          <Route path="*" element={<p>Page not found.</p>} />
        </Routes>
      </main>
    </div>
  );
}
