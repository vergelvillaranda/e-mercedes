import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

test("application navigation uses Next links without full document anchors",()=>{
  for(const file of ["src/components/layout/topbar.tsx","src/features/notifications/notification-center.tsx","src/features/search/search-workspace.tsx","src/features/dashboard/dashboard-workspace.tsx","src/features/dashboard/analytics-overview.tsx"]){
    const source=readFileSync(file,"utf8");assert.match(source,/import Link from "next\/link"|import \{ NavigationLink as Link \} from "\.\/navigation-link"/);assert.doesNotMatch(source,/<a\s/);
  }
  for(const file of ["src/features/search/search-workspace.tsx","src/features/notifications/notification-center.tsx"])assert.match(readFileSync(file,"utf8"),/prefetch=\{false\}/);
});
test("all shared-shell links defer prefetch to pointer, keyboard or touch intent",()=>{
  const source=readFileSync("src/components/layout/navigation-link.tsx","utf8");
  assert.match(source,/import Link from "next\/link"/);assert.match(source,/prefetch=\{intent \? null : false\}/);
  for(const event of ["onMouseEnter","onFocus","onTouchStart"])assert.match(source,new RegExp(event+"=\\{event =>"));
  assert.doesNotMatch(source,/fetch\(|router\.|setTimeout|setInterval|localStorage|sessionStorage|getDatabase|SUPABASE/);
  for(const file of ["sidebar-navigation","app-sidebar","topbar","app-breadcrumbs","user-menu"])assert.match(readFileSync(`src/components/layout/${file}.tsx`,"utf8"),/NavigationLink as Link/);
});
test("loading skeleton is server-compatible and has no interactive table/form dependencies",()=>{
  const source=readFileSync("src/components/records/records-loading.tsx","utf8");assert.doesNotMatch(source,/use client|@tanstack|react-hook-form|useEffect|useState|getDatabase|fetch\(/);
  assert.match(source,/role="status"/);assert.match(source,/aria-busy="true"/);assert.match(source,/length: 5/);
  const visit=(directory:string):void=>{for(const file of readdirSync(directory,{withFileTypes:true})){const target=directory+"/"+file.name;if(file.isDirectory())visit(target);else if(file.name==="loading.tsx")assert.doesNotMatch(readFileSync(target,"utf8"),/components\/records\/data-table/);}};visit("src/app/(workspace)");
  for(const file of ["src/features/search/search-workspace.tsx","src/features/reports/reports-workspace.tsx"])assert.doesNotMatch(readFileSync(file,"utf8"),/components\/records\/data-table/);
});
test("loading boundaries cover workspace layouts and both TUPAD leaves",()=>{
  for(const file of ["src/app/(workspace)/loading.tsx","src/app/(workspace)/programs/tupad/beneficiaries/loading.tsx","src/app/(workspace)/programs/tupad/applicants/loading.tsx"])assert.ok(readFileSync(file,"utf8").includes("loading")||readFileSync(file,"utf8").includes("RecordsLoading"));
  assert.match(readFileSync("src/app/(workspace)/layout.tsx","utf8"),/dynamic = "force-dynamic"/);
  assert.match(readFileSync("src/lib/auth/server.ts","utf8"),/supabase.auth.getUser\(\)/);
  assert.match(readFileSync("src/app/(workspace)/programs/tupad/beneficiaries/page.tsx","utf8"),/await requirePageAccess/);
  assert.match(readFileSync("src/app/(workspace)/programs/tupad/applicants/page.tsx","utf8"),/await requirePageAccess/);
});
test("navigation feedback uses framework pending state rather than timers or route caches",()=>{
  const source=readFileSync("src/components/layout/navigation-pending.tsx","utf8");assert.match(source,/useLinkStatus\(\)/);assert.doesNotMatch(source,/setTimeout|setInterval|localStorage|sessionStorage|router\.refresh|router\.push/);
  for(const file of ["src/components/layout/sidebar-navigation.tsx","src/features/tupad/management/workspace.tsx"])assert.match(readFileSync(file,"utf8"),/<NavigationPending/);
});
test("navigation branch identity is stable across pathname changes",()=>{
  const source=readFileSync("src/components/layout/sidebar-navigation.tsx","utf8");
  assert.match(source,/<NavigationBranch key=\{item.href\}/);assert.doesNotMatch(source,/key=\{item.href\+pathname\}/);
  assert.equal(source.match(/renderItems\(item.children\)/g)?.length,1,"nested items have one rendering path");
});
