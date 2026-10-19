import { defineConfig } from "@playwright/test";

// No environment-selected target, existing dev server, persistent profile,
// traces, screenshots, videos, saved storage state or production Auth.
const baseURL="http://127.0.0.1:4318";
for(const key of ["PLAYWRIGHT_BASE_URL","BASE_URL","E2E_BASE_URL"]){
  if(process.env[key])throw new Error("R03 refuses environment-selected browser targets.");
}
export default defineConfig({
  testDir:"./tests/browser",testMatch:"**/*.spec.ts",fullyParallel:false,workers:1,
  retries:0,timeout:30_000,reporter:"line",outputDir:".r03-artifacts/test-results",
  use:{baseURL,headless:true,trace:"off",screenshot:"off",video:"off",serviceWorkers:"block",
    browserName:"chromium",channel:"chrome",launchOptions:{chromiumSandbox:true},
    actionTimeout:10_000,navigationTimeout:15_000},
  webServer:{command:"node --import tsx tests/browser/support/server.ts",
    url:baseURL+"/__r03/health",reuseExistingServer:false,timeout:120_000,
    env:{NODE_ENV:"test",DATABASE_URL:"",DATABASE_MIGRATION_URL:"",DATABASE_SSL_CA:"",
      NEXT_PUBLIC_SUPABASE_URL:"",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:""}},
});
