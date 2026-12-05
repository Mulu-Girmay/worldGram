import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { readFileSync } from "node:fs";

const packageInfo = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
);
const pwaBuildId = `${packageInfo.version}-${Date.now().toString(36)}`;

// https://vite.dev/config/
export default defineConfig({
  define: {
    "import.meta.env.VITE_PWA_BUILD_ID": JSON.stringify(pwaBuildId),
  },
  plugins: [react(), tailwindcss()],
  build: {
    manifest: "vite-manifest.json",
    rollupOptions: {
      output: {
        manualChunks: {
          router: ["react-router-dom"],
          redux: ["@reduxjs/toolkit", "react-redux", "redux"],
          network: ["axios", "socket.io-client"],
          icons: ["lucide-react", "react-icons"],
        },
      },
    },
  },
});
