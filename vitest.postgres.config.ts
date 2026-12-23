import { defineConfig } from "vitest/config";
import path from "node:path";
const shim = path.resolve(__dirname, "tests/postgres/firebase-shim.ts");
export default defineConfig({
  plugins: [{
    name: "rules-tests-on-postgres", enforce: "pre",
transform: (code, id) => id.endsWith("firestore.rules.test.mjs")
      ? code.replace(/from "(node:test|firebase\/(firestore|storage)|@firebase\/rules-unit-testing)"/g, `from ${JSON.stringify(shim)}`) : undefined,
  }],
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: { include: ["tests/firestore.rules.test.mjs", "tests/postgres/*.test.ts"], fileParallelism: false, testTimeout: 30_000, hookTimeout: 60_000 },
});
