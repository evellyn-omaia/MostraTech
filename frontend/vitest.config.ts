import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["src/testes/preparacao.ts"],
    include: ["src/testes/**/*.test.ts", "src/testes/**/*.test.tsx"],
  },
});
