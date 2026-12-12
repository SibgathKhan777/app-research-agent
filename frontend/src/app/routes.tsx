import { lazy } from "react";
import { createBrowserRouter, type RouteObject } from "react-router-dom";
import { Shell } from "./Shell";

// Every page is its own chunk: the first load only pays for the shell and the page being opened.
const Overview = lazy(() => import("../pages/Overview"));
const Workspace = lazy(() => import("../pages/Workspace"));
const Integrations = lazy(() => import("../pages/Integrations"));
const IntegrationDetail = lazy(() => import("../pages/IntegrationDetail"));
const Compare = lazy(() => import("../pages/Compare"));
const McpExplorer = lazy(() => import("../pages/McpExplorer"));
const History = lazy(() => import("../pages/History"));
const Evidence = lazy(() => import("../pages/Evidence"));
const Analytics = lazy(() => import("../pages/Analytics"));
const Review = lazy(() => import("../pages/Review"));
const SettingsPage = lazy(() => import("../pages/Settings"));
const NotFound = lazy(() => import("../pages/NotFound"));

export const routes: RouteObject[] = [{
  element: <Shell />,
  children: [
    { index: true, element: <Overview /> },
    { path: "workspace", element: <Workspace /> },
    { path: "integrations", element: <Integrations /> },
    { path: "integrations/compare", element: <Compare /> },
    { path: "integrations/:slug", element: <IntegrationDetail /> },
    { path: "mcp", element: <McpExplorer /> },
    { path: "history", element: <History /> },
    { path: "evidence", element: <Evidence /> },
    { path: "analytics", element: <Analytics /> },
    { path: "review", element: <Review /> },
    { path: "settings", element: <SettingsPage /> },
    { path: "*", element: <NotFound /> },
  ],
}];

export const createRouter = () => createBrowserRouter(routes);
