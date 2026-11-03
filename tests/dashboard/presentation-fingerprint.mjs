import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

/** Content-based freshness for an isolated compiled test app. Workspace
 * restoration/clock skew makes mtime comparisons unreliable. Only source code
 * is read, never .env files, credentials, generated output or live services. */
export function presentationFingerprint(root) {
  function sourceFiles(directory) {
    return readdirSync(path.join(root,directory),{withFileTypes:true}).flatMap(entry=>{
      const filename=path.join(directory,entry.name);
      return entry.isDirectory()?sourceFiles(filename):/\.(?:ts|tsx|css)$/.test(entry.name)?[filename]:[];
    });
  }
  // Browser assertion files execute in the test runner, not this Next build.
  // Hash actual compiled inputs, so correcting an assertion never requires
  // rebuilding unchanged application code. All source and fixture boundaries
  // remain pinned; no source-freshness bypass is introduced.
  const files=[...sourceFiles("src"),...sourceFiles("tests/tupad-persistence/next-fixture/app"),
    ...sourceFiles("tests/tupad-import/preview"),"tests/ui/feedback-fixture.tsx","public/peso-mark.png","public/dtr-logo.png","public/church1.png","public/church1.webp","src/app/favicon.ico","src/app/icon.png","src/app/apple-icon.png",
    "tests/tupad-persistence/next-fixture/next.config.mjs","tests/tupad-persistence/next-fixture/mock-auth.ts","tests/tupad-persistence/next-fixture/management-capabilities.ts","tests/tupad-persistence/next-fixture/management-runtime.ts","tests/tupad-persistence/next-fixture/arta-network-guard.cjs","tests/dashboard/presentation-fingerprint.mjs"].sort();
  const digest=createHash("sha256");
  for(const filename of files)digest.update(filename).update("\0").update(readFileSync(path.join(root,filename))).update("\0");
  return digest.digest("hex");
}
