import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

declare const process: { env: Record<string, string | undefined> };
const port = Number(process.env.PORT) || 4173;

export default defineConfig({
  plugins: [react()],
  server: { host: "127.0.0.1", port },
  preview: { host: "127.0.0.1", port }
});
