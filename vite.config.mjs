import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { importProduct } from "./import.mjs";
export default defineConfig({
  plugins: [
    react(),
    {
      name: "pairly",
      configureServer(server) {
        server.middlewares.use("/api/import", importProduct);
      },
    },
  ],
});
