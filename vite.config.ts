import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

export default defineConfig(({ mode }) => ({
  base: "./",
  // An open desktop window may still lazy-load chunks from the previous build.
  // account.html is the Clerk sign-in window, served to this computer only by the sync host.
  build: {
    ...(mode === 'release' ? { outDir: 'runtime/release-ui', emptyOutDir: true } : { emptyOutDir: false }),
    rollupOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), account: fileURLToPath(new URL('./account.html', import.meta.url)) } },
  },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: false,
  },
}));
