import type { Decorator, Preview } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import { MemoryRouter } from "react-router-dom";
import { TooltipProvider } from "@radix-ui/react-tooltip";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/source-serif-4/400.css";
import "../src/index.css";

// Same mechanism as the app: <html data-theme> drives every token.
const withTheme: Decorator = (Story, ctx) => {
  const theme = ctx.globals.theme as "light" | "dark";
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <div className="bg-canvas p-6 text-ink"><Story /></div>;
};

const client = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
const withProviders: Decorator = (Story) => (
  <QueryClientProvider client={client}><TooltipProvider delayDuration={150}><MemoryRouter><Story /></MemoryRouter></TooltipProvider></QueryClientProvider>
);

const preview: Preview = {
  globalTypes: {
    theme: {
      description: "Colour theme",
      toolbar: { title: "Theme", icon: "mirror", items: [{ value: "light", title: "Light" }, { value: "dark", title: "Dark" }], dynamicTitle: true },
    },
  },
  initialGlobals: { theme: "light" },
  decorators: [withTheme, withProviders],
  parameters: { layout: "fullscreen", a11y: { test: "error" }, controls: { expanded: true } },
};
export default preview;
