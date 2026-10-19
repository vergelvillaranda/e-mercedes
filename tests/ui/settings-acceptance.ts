import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

/** Actual webpack-compiled UI. Identity mocked; all external egress refused by
 * caller. Screenshots contain no employee, citizen, credential or session data. */
export async function runSettingsAcceptance(page: Page, origin: string, report: (name: string, run: () => Promise<void>) => Promise<void>) {
  const scenario = (name: string, run: () => Promise<void>) => report(name, async () => { try { await run(); } catch(error) { process.stdout.write(JSON.stringify({settingsAssertion: error instanceof Error ? error.message.split("\n").slice(0,14).join("\n").slice(0,1500) : "Assertion failed"})+"\n"); throw error; } });
  const destination = ".r03-artifacts/settings-review";
  mkdirSync(destination, { recursive: true });
  const visit = async () => { await page.goto(origin + "/administration/settings"); await expect(page.getByRole("heading", { name: "Application Settings", exact: true })).toBeVisible(); };
  const choose = async (name: string) => { const select = page.getByLabel("Settings category", { exact: true }); if (await select.isVisible()) await select.selectOption({ label: name }); else await page.getByRole("navigation", { name: "Settings categories", exact: true }).getByText(name, { exact: true }).click(); };
  const capture = async (name: string) => { await page.evaluate(() => document.fonts.ready); await page.mouse.move(0, 0); await page.screenshot({ path: `${destination}/${name}.png`, animations: "disabled" }); await page.screenshot({ path: `${destination}/${name}-full.png`, fullPage: true, animations: "disabled" }); };
  const fit = async (stage: string) => {
    const metrics = await page.evaluate(() => ({width:innerWidth,scroll:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll(".settings-workspace *")].filter(node=>{const box=node.getBoundingClientRect();return box.width>0&&(box.right>innerWidth+1||box.left< -1);}).slice(0,8).map(node=>({tag:node.tagName,class:typeof node.className==="string"?node.className:"svg",left:node.getBoundingClientRect().left,right:node.getBoundingClientRect().right}))}));
    if(metrics.scroll>metrics.width){process.stdout.write(JSON.stringify({settingsOverflow:{stage,...metrics}})+"\n");await capture("debug-overflow-"+metrics.width);}
    assert.ok(metrics.scroll<=metrics.width,"Settings overflow: "+stage);
  };
  await page.emulateMedia({ reducedMotion: "reduce", contrast: "no-preference", forcedColors: "none" });
  await scenario("Settings reference composition has separate category, appearance and illustrative-preview columns", async () => {
    await page.setViewportSize({ width: 1672, height: 941 }); await visit();
    const nav = (await page.locator(".settings-categories").boundingBox())!, controls = (await page.locator(".settings-controls").boundingBox())!, preview = (await page.locator(".settings-live").boundingBox())!;
    assert.ok(nav.x < controls.x && controls.x < preview.x && Math.abs(nav.y - controls.y) < 30);
    assert.ok(preview.width >= 350 && preview.height >= 360);
    await expect(page.locator(".settings-category-nav button")).toHaveCount(8);
    await expect(page.locator(".settings-category-nav button[aria-pressed=true]")).toContainText("Appearance");
    await expect(page.locator(".settings-appearance")).toHaveCSS("backdrop-filter", "blur(18px) saturate(1.4)");
    await expect(page.getByRole("img", { name: /Fictional dashboard illustration/ })).toBeVisible();
    await expect(page.locator(".settings-tagline")).toContainText("Community Growth");
    assert.ok((await page.request.get(origin + "/church1.png")).ok());
    assert.match(await page.locator(".settings-hero").evaluate(node => getComputedStyle(node, "::after").backgroundImage), /church1\.png/);
    await expect(page.getByRole("button", { name: /^Light Clean/ })).toBeDisabled();
    await expect(page.getByRole("switch", { name: "Compact Density" })).toBeDisabled();
    await expect(page.getByRole("list", { name: /Brand palette preview/ }).getByRole("listitem")).toHaveCount(6);
    await capture("settings-reference-1672");
    await page.locator(".settings-live").screenshot({ path: `${destination}/settings-live-preview.png`, animations: "disabled" });
  });
  await scenario("Settings sidebar selection, shell control, preview and keyboard tooltip share one nonpersistent state", async () => {
    await page.getByRole("button", { name: /^Collapsed Show icons/ }).click();
    await expect(page.locator(".app-atmosphere")).toHaveAttribute("data-sidebar-collapsed", "true");
    await expect(page.locator(".desktop-sidebar")).toHaveCSS("width", "76px");
    await expect(page.locator(".settings-miniature")).toHaveAttribute("data-collapsed", "true");
    await expect(page.getByRole("button", { name: /^Collapsed Show icons/ })).toHaveAttribute("aria-pressed", "true");
    const link = page.getByRole("navigation", { name: "Application navigation" }).getByRole("link", { name: "Dashboard", exact: true });
    await page.keyboard.press("Tab"); await link.focus(); await expect(page.getByRole("tooltip")).toHaveText("Dashboard");
    await page.keyboard.press("Escape"); await capture("settings-sidebar-collapsed");
    const expand = page.getByRole("button", { name: "Expand application sidebar", exact: true }); await expand.focus(); await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Collapse application sidebar", exact: true })).toBeFocused();
    await expect(page.getByRole("button", { name: /^Expanded Show labels/ })).toHaveAttribute("aria-pressed", "true");
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
    await page.getByRole("button", { name: /^Collapsed Show icons/ }).click(); await page.reload();
    await expect(page.locator(".app-atmosphere")).toHaveAttribute("data-sidebar-collapsed", "false");
  });
  for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) await scenario(`Settings real compiled layout and categories remain usable at ${width}px`, async () => {
    await page.setViewportSize({ width, height: 1000 }); await visit();
    await fit("Appearance");
    for (const name of ["Notifications", "Language & Region", "Accessibility", "Privacy & Security", "Workspace Preferences", "System Information", "Account & Profile", "Appearance"]) {
      await choose(name); await expect(page.getByRole("region", { name, exact: true })).toBeVisible();
      await fit(name);
    }
    if (width === 390) { await capture("settings-mobile-390"); await page.getByRole("button", { name: "Open navigation", exact: true }).click(); const drawer = page.getByRole("dialog", { name: "Workspace navigation" }); await expect(drawer.getByRole("link", { name: "Dashboard", exact: true })).toBeVisible(); await page.keyboard.press("Escape"); await expect(page.getByRole("button", { name: "Open navigation", exact: true })).toBeFocused(); }
    if (width === 768) await capture("settings-tablet-768");
    if (width === 1440) await capture("settings-desktop-1440");
  });
  await scenario("Settings categories preserve security, language, device preference and no-write boundaries", async () => {
    const mutations: string[] = [], listener = (request: import("@playwright/test").Request) => { if (request.method() !== "GET") mutations.push(new URL(request.url()).pathname); };
    page.on("request", listener);
    try {
      await page.setViewportSize({ width: 1672, height: 941 }); await visit(); await choose("Notifications");
      await expect(page.getByRole("button", { name: "Notification preferences unavailable" })).toBeDisabled(); await capture("settings-notifications");
      await choose("Language & Region"); await expect(page.getByLabel("Display language", { exact: true })).toBeDisabled(); await expect(page.getByLabel("Display language", { exact: true })).toHaveValue("en");
      await choose("Appearance"); await page.emulateMedia({ colorScheme: "dark" }); await expect(page.getByRole("status")).toContainText("Dark (not applied)");
      await choose("Accessibility"); await expect(page.getByRole("region", { name: "Accessibility", exact: true }).getByRole("status")).toContainText("On (device preference)");
      await expect(page.locator("#settings-content .motion-surface")).toHaveCount(0);
      await expect(page.locator("#settings-content")).toHaveAttribute("data-motion", "off");
      await choose("Account & Profile"); const profile = page.getByRole("link", { name: "Open profile", exact: true }); await profile.focus(); await expect(profile).toBeFocused(); await page.keyboard.press("Tab"); await expect(page.getByRole("link", { name: "Account security information", exact: true })).toBeFocused();
      await expect(page.locator('input[type="password"],input[name="actorId"],iframe')).toHaveCount(0);
      assert.deepEqual(mutations, []); assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
    } finally { page.off("request", listener); await page.emulateMedia({ colorScheme: "light" }); }
  });
  await scenario("Settings high-contrast fallback removes glass without removing controls", async () => {
    await visit(); await page.emulateMedia({ contrast: "more" }); await expect(page.locator(".settings-appearance")).toHaveCSS("backdrop-filter", "none"); await expect(page.getByRole("button", { name: /^Collapsed Show icons/ })).toBeEnabled(); await page.emulateMedia({ contrast: "no-preference" });
  });
  await scenario("sidebar scrollbar is invisible but native wheel and keyboard scrolling work expanded and collapsed", async () => {
    await page.setViewportSize({width:1440,height:540}); await page.emulateMedia({reducedMotion:"reduce"}); await visit();
    for(const collapsed of [false,true]) {
      if(collapsed)await page.getByRole("button",{name:"Collapse application sidebar",exact:true}).click();
      const nav=page.locator(".desktop-sidebar .sidebar-scroll-area");
      await expect(nav).toHaveCSS("scrollbar-width","none"); await expect(nav).toHaveCSS("overflow-y","auto");
      assert.equal(await nav.evaluate(node=>getComputedStyle(node,"::-webkit-scrollbar").display),"none");
      assert.ok(await nav.evaluate(node=>node instanceof HTMLElement&&node.scrollHeight>node.clientHeight&&node.offsetWidth-node.clientWidth<=1));
      await nav.focus(); await expect(nav).toBeFocused(); await page.keyboard.press("Home");
      await expect.poll(()=>nav.evaluate(node=>node.scrollTop)).toBe(0);
      await page.keyboard.press("PageDown"); await expect.poll(()=>nav.evaluate(node=>node.scrollTop)).toBeGreaterThan(0);
      await page.keyboard.press("Home"); await expect.poll(()=>nav.evaluate(node=>node.scrollTop)).toBe(0);
      const pageY=await page.evaluate(()=>scrollY); await nav.hover(); await page.mouse.wheel(0,320);
      await expect.poll(()=>nav.evaluate(node=>node.scrollTop)).toBeGreaterThan(0); assert.equal(await page.evaluate(()=>scrollY),pageY);
      const last=nav.getByRole("link").last(); await last.focus(); await expect(last).toBeInViewport();
      assert.ok(await last.evaluate(node=>{const rect=node.getBoundingClientRect(),parent=node.closest("nav")!.getBoundingClientRect();return rect.top>=parent.top&&rect.bottom<=parent.bottom+1;}));
    }
    await page.locator(".desktop-sidebar").screenshot({path:destination+"/sidebar-scrollbar-hidden.png",animations:"disabled"});
  });
  await scenario("expanded sidebar toggle is half inside and half outside with both halves clickable", async () => {
    await page.setViewportSize({width:1440,height:900}); await page.emulateMedia({reducedMotion:"reduce"}); await visit();
    const sidebar=page.locator(".desktop-sidebar"),button=page.getByRole("button",{name:"Collapse application sidebar",exact:true});
    const edge=(await sidebar.boundingBox())!,toggle=(await button.boundingBox())!,center=toggle.x+toggle.width/2;
    assert.ok(Math.abs(center-edge.x-edge.width)<1,"Button center must align with sidebar outer edge");
    await expect(sidebar).toHaveCSS("overflow","visible"); await expect(sidebar.locator(":scope > .sidebar-surface")).toHaveCSS("overflow","hidden");
    for(const x of [toggle.x+toggle.width/4,toggle.x+toggle.width*3/4])assert.ok(await button.evaluate((node,point)=>document.elementFromPoint(point.x,point.y)?.closest("button")===node,{x,y:toggle.y+toggle.height/2}));
    await page.screenshot({path:destination+"/sidebar-edge-toggle.png",clip:{x:center-48,y:toggle.y-24,width:96,height:80},animations:"disabled"});
    await page.mouse.click(toggle.x+toggle.width*3/4,toggle.y+toggle.height/2);
    await expect(sidebar).toHaveCSS("width","76px");
    const expand=page.getByRole("button",{name:"Expand application sidebar",exact:true}),small=(await sidebar.boundingBox())!,inside=(await expand.boundingBox())!;
    assert.ok(inside.x>=small.x&&inside.x+inside.width<=small.x+small.width);
    await expand.focus(); await page.keyboard.press("Enter"); await expect(button).toBeFocused();
    // Focus returns before the CSS transition necessarily finishes. Verify the
    // final geometry, not two bounding boxes sampled on different motion frames.
    await expect(sidebar).toHaveCSS("width","216px");await expect(button).toHaveCSS("right","-17px");
    const restored=(await button.boundingBox())!,wide=(await sidebar.boundingBox())!;
    assert.ok(Math.abs(restored.x+restored.width/2-wide.x-wide.width)<1);
  });
  await scenario("sidebar slides in both directions without repeatedly resizing the workspace", async () => {
    await page.setViewportSize({width:1440,height:900}); await page.emulateMedia({reducedMotion:"no-preference"}); await visit();
    // The heading is server-rendered; prove hydration before measuring native
    // clicks so a cold, busy browser cannot replay them after the sample ends.
    await choose("Account & Profile"); await expect(page.getByRole("region",{name:"Account & Profile",exact:true})).toBeVisible();
    await choose("Appearance"); await expect(page.getByRole("region",{name:"Appearance",exact:true})).toBeVisible();
    const sidebar=page.locator(".desktop-sidebar"),main=page.locator(".workspace-main");
    await expect(sidebar).toHaveCSS("transition-property","width");
    assert.ok(!(await main.evaluate(node=>getComputedStyle(node).transitionProperty)).includes("padding"));
    await expect(sidebar).toHaveCSS("transition-duration","0.24s");
    for(const expected of [76,216]) {
      const result=await page.evaluate(async()=>{
        const sidebar=document.querySelector<HTMLElement>(".desktop-sidebar")!,main=document.querySelector<HTMLElement>("#workspace-content")!,button=document.querySelector<HTMLButtonElement>(".sidebar-collapse-control")!;
        let resizes=0;
        const observer=new ResizeObserver(()=>{resizes++;});observer.observe(main);
        await new Promise<number>(resolve=>requestAnimationFrame(resolve));resizes=0;
        const samples:{width:number;gap:number;scale:number}[]=[],start=performance.now(); button.click();
        while(performance.now()-start<450){await new Promise<number>(resolve=>requestAnimationFrame(resolve));const bounds=sidebar.getBoundingClientRect(),transform=getComputedStyle(main.parentElement!).transform;samples.push({width:bounds.width,gap:main.getBoundingClientRect().left-bounds.right,scale:transform==="none"?1:new DOMMatrixReadOnly(transform).a});}
        observer.disconnect();return {samples,resizes};
      });
      const frames=result.samples;
      assert.ok(frames.some(frame=>frame.width>77&&frame.width<215),"Must interpolate, not jump directly to final width");
      assert.ok(frames.every(frame=>Math.abs(frame.gap)<5),"Content must follow the sidebar edge without overlapping it");
      assert.ok(frames.every(frame=>frame.scale===1),"Text must never scale during sidebar motion");
      assert.ok(result.resizes<=2,"Charts and content must resize once, not every animation frame");
      // Completion is eventual, not a promise about this device's frame rate.
      await expect(sidebar).toHaveCSS("width",`${expected}px`);
      await expect(page.locator("[data-sidebar-animating]")).toHaveCount(0);
      await expect(main).toHaveCSS("transform","none");
    }
    await expect(page.locator(".settings-appearance")).toHaveCSS("backdrop-filter","blur(18px) saturate(1.4)");
  });
  await scenario("interrupted sidebar motion cleans up on reversal, breakpoint and reduced-motion changes", async () => {
    await page.setViewportSize({width:1440,height:900}); await page.emulateMedia({reducedMotion:"no-preference"}); await visit();
    await choose("Account & Profile"); await expect(page.getByRole("region",{name:"Account & Profile",exact:true})).toBeVisible();
    await choose("Appearance"); await expect(page.getByRole("region",{name:"Appearance",exact:true})).toBeVisible();
    assert.equal(await page.evaluate(async()=>{const button=document.querySelector<HTMLButtonElement>(".sidebar-collapse-control")!;button.click();await new Promise<number>(resolve=>requestAnimationFrame(resolve));const collapsed=button.getAttribute("aria-expanded")==="false";button.click();return collapsed;}),true);
    await expect(page.locator(".desktop-sidebar")).toHaveCSS("width","216px");
    await expect(page.locator("[data-sidebar-animating]")).toHaveCount(0);
    await expect(page.locator(".workspace-main")).toHaveCSS("transform","none");
    await page.getByRole("button",{name:"Collapse application sidebar",exact:true}).click();
    await page.setViewportSize({width:390,height:900});
    await expect(page.locator("[data-sidebar-animating]")).toHaveCount(0);
    await expect(page.locator(".workspace-main")).toHaveCSS("transform","none");
    await page.setViewportSize({width:1440,height:900});
    await page.getByRole("button",{name:"Expand application sidebar",exact:true}).click();
    await page.emulateMedia({reducedMotion:"reduce"});
    const sidebar=page.locator(".desktop-sidebar"),main=page.locator(".workspace-main");
    await expect.poll(()=>sidebar.evaluate(node=>parseFloat(getComputedStyle(node).transitionDuration))).toBeLessThanOrEqual(0.001);
    await expect.poll(()=>main.evaluate(node=>parseFloat(getComputedStyle(node).transitionDuration))).toBeLessThanOrEqual(0.001);
    await page.getByRole("button",{name:"Collapse application sidebar",exact:true}).click(); await expect(sidebar).toHaveCSS("width","76px");
    assert.equal(await sidebar.evaluate(node=>node.getAnimations().filter(animation=>"transitionProperty" in animation&&animation.transitionProperty==="width").length),0);
    await expect(page.locator("[data-sidebar-animating]")).toHaveCount(0);await expect(main).toHaveCSS("transform","none");
  });
  await scenario("mobile drawer hides its scrollbar while retaining scroll access and Escape focus restoration", async () => {
    await page.setViewportSize({width:390,height:520}); await visit();
    const trigger=page.getByRole("button",{name:"Open navigation",exact:true}); await trigger.click();
    const drawer=page.getByRole("dialog",{name:"Workspace navigation",exact:true}),nav=drawer.getByRole("navigation",{name:"Application navigation",exact:true});
    await expect(nav).toHaveCSS("scrollbar-width","none"); await expect(nav).toHaveCSS("overflow-y","auto");
    await nav.focus(); await page.keyboard.press("PageDown"); await expect.poll(()=>nav.evaluate(node=>node.scrollTop)).toBeGreaterThan(0);
    const last=nav.getByRole("link").last(); await last.focus(); await expect(last).toBeInViewport();
    await page.keyboard.press("Escape"); await expect(drawer).toHaveCount(0); await expect(trigger).toBeFocused();
  });
}
