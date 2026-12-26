import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { importProduct } from "./import.mjs";
import { serveMirror } from "./mirror-files.mjs";
export default defineConfig({
  plugins: [
    react(),
    {
      name: "pairly",
      configureServer(server) {
        server.middlewares.use("/api/import", importProduct);
        server.middlewares.use((req, res, next) =>
          req.url?.startsWith("/mirror-") ? serveMirror(req, res) : next(),
        );
      },
    },
  ],
});
