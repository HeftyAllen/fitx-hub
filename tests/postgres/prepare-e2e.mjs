// Points a copy of the browser suite at PostgreSQL. The checks themselves are not touched.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
mkdirSync("tests/postgres/.e2e", { recursive: true });
writeFileSync("tests/postgres/.e2e/workspaces.spec.ts", readFileSync("tests/browser/workspaces.spec.ts", "utf8")
  .replace(/from "(firebase\/firestore|@firebase\/rules-unit-testing)"/g, 'from "../e2e-shim"').replaceAll('import("firebase/firestore")', 'import("../e2e-shim")').replaceAll('"../../src/', '"../../../src/'));
