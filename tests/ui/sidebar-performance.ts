import assert from "node:assert/strict";
import { expect, type Page } from "@playwright/test";

/** Metadata-only profiling of the network-isolated, fictional compiled app.
 * Resize counts are structural evidence; elapsed times are not device promises. */
export async function profileSidebar(page: Page, origin: string) {
  await page.setViewportSize({width:1440,height:900});
  await page.emulateMedia({reducedMotion:"no-preference"});
  const cdp=await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  try {
    for(const route of ["/administration/settings","/dashboard?mode=demonstration"]) {
      await page.goto(origin+route); await page.evaluate(()=>document.fonts.ready);
      // Warm hydration/chart rasterization separately from steady-state motion.
      await page.getByRole("button",{name:"Collapse application sidebar",exact:true}).click();
      await expect(page.locator(".desktop-sidebar")).toHaveCSS("width","76px");
      await page.getByRole("button",{name:"Expand application sidebar",exact:true}).click();
      await expect(page.locator(".desktop-sidebar")).toHaveCSS("width","216px");
      await expect.poll(()=>page.evaluate(()=>document.getAnimations().filter(animation=>animation.playState==="running").length)).toBe(0);
      const before=await cdp.send("Performance.getMetrics");
      const samples=[];
      for(let attempt=0;attempt<4;attempt++)samples.push(await page.evaluate(async()=>{
        const content=document.querySelector<HTMLElement>("#workspace-content")!,button=document.querySelector<HTMLButtonElement>(".sidebar-collapse-control")!;
        let resizes=0;
        const observer=new ResizeObserver(()=>{resizes++;});observer.observe(content);
        await new Promise<number>(resolve=>requestAnimationFrame(resolve));resizes=0;
        const frames:number[]=[],start=performance.now(); button.click();
        while(performance.now()-start<450){frames.push(await new Promise<number>(resolve=>requestAnimationFrame(resolve)));}
        observer.disconnect();
        return {contentResizes:resizes,frames:frames.length,longFrames:frames.slice(1).filter((time,index)=>time-frames[index]>34).length};
      }));
      const after=await cdp.send("Performance.getMetrics");
      const metric=(values:typeof before,name:string)=>values.metrics.find(item=>item.name===name)?.value??0;
      const layoutMs=(metric(after,"LayoutDuration")-metric(before,"LayoutDuration"))*1000;
      const styleMs=(metric(after,"RecalcStyleDuration")-metric(before,"RecalcStyleDuration"))*1000;
      assert.ok(samples.every(sample=>sample.frames>0));
      assert.ok(samples.every(sample=>sample.contentResizes<=2),"Sidebar motion must not resize the workspace on every frame");
      process.stdout.write(JSON.stringify({sidebarProfile:{route,samples,layoutMs:Math.round(layoutMs*100)/100,styleMs:Math.round(styleMs*100)/100}})+"\n");
    }
  } finally { await cdp.detach(); }
}
