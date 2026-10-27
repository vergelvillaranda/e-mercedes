import { copyFileSync, mkdirSync, readdirSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
if (process.argv.slice(2).join(" ") !== "--isolated-ui" || process.cwd() !== "/home/vergelvillaranda/e-peso-mercedes") throw new Error("ISOLATED_UI_OPT_IN_REQUIRED");
const fixture = "tests/tupad-persistence/next-fixture";
if (readdirSync(fixture).some(name => /^\.env(?:\.|$)/.test(name))) throw new Error("FIXTURE_ENVIRONMENT_REFUSED");
mkdirSync(fixture + "/public", { recursive: true });
for (const name of ["favicon.ico", "icon.png", "apple-icon.png"]) copyFileSync("src/app/" + name, fixture + "/app/" + name);
copyFileSync("public/peso-mark.png", fixture + "/public/peso-mark.png");
copyFileSync("public/dtr-logo.png", fixture + "/public/dtr-logo.png");
// Operator-supplied, approved decorative Settings image; no generated substitute.
copyFileSync("public/church1.png", fixture + "/public/church1.png");
// Keep Bricolage in the isolated build without making a Google/network request.
const media = ".next/static/media";
if (!existsSync(media)) throw new Error("LOCAL_BRICOLAGE_FONT_REQUIRED");
const candidates = readdirSync(media).filter(name => name.endsWith("-s.p.woff2"));
if (candidates.length !== 1) throw new Error("REVIEW_LOCAL_BRICOLAGE_FONT");
const font = readFileSync(path.join(media, candidates[0]));
copyFileSync(path.join(media, candidates[0]), fixture + "/public/fixture-bricolage.woff2");
console.log(JSON.stringify({ fixtureAssetsPrepared: true, existingLocalFontBytes: font.length, originalLogoModified: false, hostedRequests: 0 }));
