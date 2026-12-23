import base from "./playwright.config";
export default { ...base, testDir: "./tests/postgres/.e2e", outputDir: "test-results/postgres",
  webServer: [base.webServer, { command: "node tests/postgres/e2e-server.mjs", port: 55433, reuseExistingServer: false }].flat() };
