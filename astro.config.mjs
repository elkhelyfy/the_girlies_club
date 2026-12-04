// @ts-check
import { defineConfig, envField } from "astro/config";
import node from "@astrojs/node";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";

// https://astro.build/config
export default defineConfig({
  output: "server",
  adapter: node({
    mode: "standalone",
  }),

  // React powers the interactive islands on the landing page (FAQ accordion,
  // craft tabs, mobile menu). Tailwind is scoped to the landing stylesheet
  // (src/styles/landing.css) so the admin and member area keep their own CSS.
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
  },

  env: {
    schema: {
      // The code that unlocks /admin. Optional so the public site still runs
      // without it — /admin just stays locked until it's set.
      ADMIN_CODE: envField.string({ context: "server", access: "secret", optional: true }),
    },
  },
});
