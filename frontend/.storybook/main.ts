import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  stories: ["../src/**/*.stories.@(ts|tsx)"],
  addons: ["@storybook/addon-a11y"],
  framework: { name: "@storybook/react-vite", options: {} },
  core: { disableTelemetry: true }, // no usage data leaves the machine
  // the app's vite config (Tailwind, React compiler) applies; the bundle analyzer and dev proxy do not matter here
};
export default config;
