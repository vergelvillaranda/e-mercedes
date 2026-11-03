import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, utimesSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { presentationFingerprint } from "../dashboard/presentation-fingerprint.mjs";
import { DARK_PREFERENCE, REDUCED_MOTION, readDevicePreference, subscribeDevicePreference } from "../../src/features/settings/device-preference";

for(const query of [DARK_PREFERENCE,REDUCED_MOTION] as const)test(`device observation has no theme/security side effects: ${query}`,()=>{
  let observed="";const events:string[]=[];
  const media=(value:string)=>{observed=value;return {matches:true,addEventListener:()=>{events.push("subscribe");},removeEventListener:()=>{events.push("unsubscribe");}};};
  assert.equal(readDevicePreference(query,media),"yes");assert.equal(observed,query);
  assert.equal(readDevicePreference(query,()=>({...media(query),matches:false})),"no");
  const cleanup=subscribeDevicePreference(query,()=>{},media);assert.deepEqual(events,["subscribe"]);cleanup();assert.deepEqual(events,["subscribe","unsubscribe"]);
});
test("SSR and missing or failing browser APIs have explicit unavailable states",()=>{
  assert.equal(readDevicePreference(DARK_PREFERENCE),"unavailable");
  assert.equal(readDevicePreference(DARK_PREFERENCE,()=>{throw new Error("SYNTHETIC_PRIVATE_DEVICE_DIAGNOSTIC");}),"unavailable");
  assert.doesNotThrow(()=>subscribeDevicePreference(REDUCED_MOTION,()=>{})());
  assert.doesNotThrow(()=>subscribeDevicePreference(DARK_PREFERENCE,()=>{},()=>{throw new Error("SYNTHETIC_PRIVATE_DEVICE_DIAGNOSTIC");})());
});
test("device change listeners fire and are removed using the same callback",()=>{
  let callback:(()=>void)|undefined,calls=0;
  const media=()=>({matches:false,addEventListener:(_type:string,fn:()=>void)=>{callback=fn;},removeEventListener:(_type:string,fn:()=>void)=>{assert.equal(fn,callback);callback=undefined;}});
  // Minimal synthetic MQL: only the three production-observed members exist.
  const cleanup=subscribeDevicePreference(DARK_PREFERENCE,()=>{calls++;},()=>media() as unknown as MediaQueryList);callback!();assert.equal(calls,1);cleanup();assert.equal(callback,undefined);
});
test("unsupported listener methods never leak diagnostics during setup or cleanup",()=>{
  const bad=()=>({matches:false,addEventListener:()=>{throw new Error("PRIVATE");},removeEventListener:()=>{}});
  assert.doesNotThrow(()=>subscribeDevicePreference(DARK_PREFERENCE,()=>{},bad)());
  const cleanup=subscribeDevicePreference(DARK_PREFERENCE,()=>{},()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{throw new Error("PRIVATE");}}));assert.doesNotThrow(cleanup);
});
test("existing settings.view leaf protection precedes Settings rendering",()=>{
  const source=readFileSync("src/app/(workspace)/administration/settings/page.tsx","utf8");
  assert.match(source,/await requirePageAccess\("\/administration\/settings"\)/);
  assert.ok(source.indexOf("await requirePageAccess")<source.indexOf("return <SettingsWorkspace"));
  assert.deepEqual(readdirSync("src/app/(workspace)/administration/settings").sort(),["error.tsx","loading.tsx","page.tsx"]);
});
test("settings creates no preference API, identity mutation, persistence or permission mechanism",()=>{
  for(const file of readdirSync("src/features/settings"))assert.doesNotMatch(readFileSync("src/features/settings/"+file,"utf8"),/fetch\(|process\.env|localStorage|sessionStorage|document\.cookie|console\.|getDatabase\(|updateUser\(|requestPermission\(|\.classList\.|\.setAttribute\(/);
  const source=readFileSync("src/features/settings/settings-workspace.tsx","utf8");
  assert.match(source,/English is the only implemented language/);assert.match(source,/No theme preference is stored/);
  assert.doesNotMatch(source,/input[^>]*type="password"|roleId|actorId|use server/);
});
test("approved Settings categories and preview never add fake live operations",()=>{
  const source=readFileSync("src/features/settings/settings-workspace.tsx","utf8"),preview=readFileSync("src/features/settings/settings-preview.tsx","utf8");
  for(const title of ["Appearance","Account & Profile","Notifications","Language & Region","Accessibility","Privacy & Security","Workspace Preferences","System Information"])assert.ok(source.includes(title));
  assert.match(source,/useSidebarPreference/);assert.match(source,/role="switch"[^>]*aria-checked=\{false\} disabled/);assert.match(source,/Accent customization is not enabled/);
  assert.match(preview,/Fictional dashboard illustration/);assert.doesNotMatch(preview,/<iframe|fetch\(|DEMO_RECORDS|\.server|AuthUser/);
  assert.doesNotMatch(source,/https?:|\.jpe?g|\.webp/); // No unapproved church substitution.
});
test("Settings hero uses the approved church image with clouds",()=>{
  const css=readFileSync("src/app/globals.css","utf8"),image=readFileSync("public/church1.png");
  assert.match(css,/url\("\/church1\.webp"\)/);assert.doesNotMatch(css,/url\("\/church\.png"\)/);
  assert.equal(image.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
  assert.ok(readFileSync("public/church1.webp").byteLength < image.byteLength / 10);
});
test("sidebar has a single shell-owned state and retains permission-filtered icon navigation",()=>{
  const shell=readFileSync("src/components/layout/app-shell.tsx","utf8"),navigation=readFileSync("src/components/layout/sidebar-navigation.tsx","utf8"),preference=readFileSync("src/components/layout/sidebar-preference.tsx","utf8");
  assert.match(shell,/const \[sidebarCollapsed, setSidebarCollapsed\] = useState\(false\)/);assert.match(shell,/SidebarPreference.Provider/);
  assert.match(navigation,/allowedHrefs.includes\(item.href\)/);assert.match(navigation,/collapsed \? "sr-only"/);assert.match(navigation,/TooltipTrigger render=\{link\}/);
  assert.doesNotMatch(preference,/localStorage|document\.cookie|fetch\(|process\.env|permissions/);
});
test("sidebar hides only its scrollbar and avoids per-frame workspace resizing",()=>{
  const navigation=readFileSync("src/components/layout/sidebar-navigation.tsx","utf8"),css=readFileSync("src/app/globals.css","utf8");
  assert.match(navigation,/sidebar-scroll-area[^\n]*overflow-y-auto overscroll-contain/);assert.match(navigation,/tabIndex=\{0\}/);assert.doesNotMatch(navigation,/scrollbar-width:thin/);
  assert.match(css,/\.sidebar-scroll-area \{ scrollbar-width: none; \}/);assert.match(css,/\.sidebar-scroll-area::-webkit-scrollbar \{ display: none; width: 0; height: 0; \}/);
  assert.match(css,/@media \(min-width: 1024px\) and \(prefers-reduced-motion: no-preference\)/);
  assert.match(css,/\.desktop-sidebar \{ transition: width 240ms var\(--motion-ease\); \}/);
  assert.doesNotMatch(css,/transition: padding-left/);
  const shell=readFileSync("src/components/layout/app-shell.tsx","utf8");
  assert.match(shell,/workspace.animate\(/);assert.match(shell,/useMemo\(\(\) => \(\{ collapsed: sidebarCollapsed, setCollapsed \}\)/);
  assert.match(shell,/animation.cancel\(\)/);assert.match(shell,/delete shell.dataset.sidebarAnimating/);
  assert.doesNotMatch(shell,/requestAnimationFrame|setInterval|setTimeout/);
});
test("expanded sidebar toggle straddles the edge without unclipping its rounded surface",()=>{
  const css=readFileSync("src/app/globals.css","utf8");
  assert.match(css,/\.sidebar-collapse-control \{[^}]*right: -17px;[^}]*width: 32px;/);
  assert.match(css,/\.desktop-sidebar \{[^}]*overflow: visible;/);
  assert.match(css,/\.desktop-sidebar > \.sidebar-surface \{ overflow: hidden; border-radius: inherit; \}/);
  assert.match(css,/\[data-sidebar-collapsed=true\] > \.desktop-sidebar \.sidebar-collapse-control \{ right: 20px; \}/);
});
test("account menu visibility follows allowed server hrefs, not a role name",()=>{
  const topbar=readFileSync("src/components/layout/topbar.tsx","utf8"),menu=readFileSync("src/components/layout/user-menu.tsx","utf8");
  assert.match(topbar,/settingsAvailable=\{allowedHrefs\.includes\("\/administration\/settings"\)\}/);
  assert.match(menu,/Link href="\/administration\/settings"/);assert.match(menu,/settingsAvailable = false/);
});
test("approved visual and accessibility infrastructure is retained",()=>{
  const css=readFileSync("src/app/globals.css","utf8"),layout=readFileSync("src/app/layout.tsx","utf8");
  assert.match(css,/--primary: #7e212a/);assert.match(css,/--brand-pastel: #bfd9dc/);assert.match(css,/@media \(prefers-reduced-motion: reduce\)/);assert.match(css,/:focus-visible/);assert.match(layout,/Bricolage_Grotesque/);assert.match(layout,/lang="en"/);
});
test("compiled freshness checks use source contents, not restored/future filesystem timestamps",()=>{
  // Disposable source-only test tree. No application files are written here.
  const root=mkdtempSync(path.join(tmpdir(),"e-peso-settings-fingerprint-"));
  try{
    for(const dir of ["src/app","tests/ui","public","tests/dashboard","tests/tupad-import/preview","tests/tupad-persistence/next-fixture/app"])mkdirSync(path.join(root,dir),{recursive:true});
    for(const name of ["src/app/favicon.ico","src/app/icon.png","src/app/apple-icon.png","public/peso-mark.png","public/dtr-logo.png","public/church1.png","public/church1.webp"])writeFileSync(path.join(root,name),"synthetic-branding-fixture");
    const source=path.join(root,"src/fixture.ts");writeFileSync(source,"export const fixture = 1;");
    writeFileSync(path.join(root,"tests/tupad-persistence/next-fixture/next.config.mjs"),"// synthetic configuration");
    const mock=path.join(root,"tests/tupad-persistence/next-fixture/mock-auth.ts");writeFileSync(mock,"// synthetic mocked identity v1");
    writeFileSync(path.join(root,"tests/tupad-persistence/next-fixture/management-capabilities.ts"),"// synthetic individual capability fixture");
    writeFileSync(path.join(root,"tests/tupad-persistence/next-fixture/management-runtime.ts"),"// synthetic runtime boundary fixture");
    writeFileSync(path.join(root,"tests/tupad-persistence/next-fixture/arta-network-guard.cjs"),"// synthetic egress guard fixture");
    writeFileSync(path.join(root,"tests/dashboard/presentation-fingerprint.mjs"),"// synthetic fingerprint helper");
    const before=presentationFingerprint(root);utimesSync(source,new Date("2099-01-01"),new Date("2099-01-01"));assert.equal(presentationFingerprint(root),before);
    writeFileSync(path.join(root,".env.local"),"SYNTHETIC_NON_SOURCE_FIXTURE");assert.equal(presentationFingerprint(root),before);
    writeFileSync(source,"export const fixture = 2;");assert.notEqual(presentationFingerprint(root),before);
    const changedSource=presentationFingerprint(root);writeFileSync(mock,"// synthetic mocked identity v2");assert.notEqual(presentationFingerprint(root),changedSource);
  }finally{rmSync(root,{recursive:true,force:true});}
});
