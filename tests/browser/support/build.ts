import { createRequire } from "node:module";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const requireForBuild = createRequire(import.meta.url);
const webpack = requireForBuild("next/dist/compiled/webpack/webpack-lib");
const postcss = requireForBuild("postcss");
const tailwind = requireForBuild("@tailwindcss/postcss");
export async function buildBrowserFixture() {
  const root=path.resolve(".");const output=path.join(root,".r03-artifacts/browser-bundle");
  process.stderr.write("R03_FIXTURE_BUILD webpack\n");
  await new Promise<void>((resolve,reject)=>{
    const compiler=webpack({ mode:"production",devtool:false,context:root,
      entry:path.join(root,"tests/browser/support/app.tsx"),output:{path:output,filename:"fixture.js",chunkFilename:"[id].[contenthash].js",publicPath:"/__r03/chunks/",clean:true},
      resolve:{extensions:[".tsx",".ts",".js"],alias:{"@":path.join(root,"src")}},
      module:{rules:[{test:/\.css$/,type:"asset/source"},{test:/\.tsx?$/,exclude:/node_modules/,use:[path.join(root,"tests/browser/support/typescript-loader.cjs")]}]},
      // PageHeader brings Next's Link through breadcrumbs. Next normally inlines
      // these build constants; this standalone fixture must do so too. Never
      // copy process.env (or a real project key) into this browser bundle.
      plugins:[new webpack.DefinePlugin({"process.env":JSON.stringify({NODE_ENV:"production"})}),
        new webpack.NormalModuleReplacementPlugin(/^@\/app\/login\/actions$/, (resource:{request:string})=>{
          resource.request=path.join(root,"tests/browser/support/browser-action.ts");
        }),
        new webpack.NormalModuleReplacementPlugin(/^\.\/actions$/, (resource:{context:string;request:string})=>{
        if(resource.context===path.join(root,"src/features/notifications"))resource.request=path.join(root,"tests/browser/support/notification-actions.ts");
        if(resource.context===path.join(root,"src/app/login"))resource.request=path.join(root,"tests/browser/support/browser-action.ts");
      })],performance:{hints:false},optimization:{minimize:false},
    });
    compiler.run((error:Error|null,stats:{hasErrors():boolean})=>compiler.close(()=>{
      if(error||stats?.hasErrors())reject(new Error("R03_FIXTURE_BUNDLE_FAILED"));else resolve();
    }));
  });
  process.stderr.write("R03_FIXTURE_BUILD styles\n");
  const source=await readFile("src/app/globals.css","utf8");
  const processed=await postcss([tailwind({base:root})]).process(source,{from:path.join(root,"src/app/globals.css")});
  // Only an already-generated local Bricolage font asset is used: no font fetch.
  let font:Buffer|undefined;
  try {const candidates=await readdir(".next/static/media");const name=candidates.find(x=>x.endsWith("-s.p.woff2"));if(name)font=await readFile(path.join(".next/static/media",name));}catch{/* Offline fallback; report absence instead of fetching. */}
  const css=(font?'@font-face{font-family:R03Bricolage;src:url(/__r03/font.woff2) format("woff2");font-weight:100 900;font-display:swap}:root{--font-bricolage-grotesque:R03Bricolage;}\n':"")+processed.css;
  const script=await readFile(path.join(output,"fixture.js"));
  const chunks=new Map<string,Buffer>();
  for(const name of await readdir(output))if(name.endsWith(".js")&&name!=="fixture.js")chunks.set(name,await readFile(path.join(output,name)));
  const allScripts=Buffer.concat([script,...chunks.values()]);
  if(/signInWithPassword|DATABASE_URL|createServerSupabaseClient/.test(allScripts.toString("utf8"))||!script.includes(Buffer.from("/__r03/login")))throw new Error("R03_BROWSER_BUNDLE_BOUNDARY_FAILED");
  if(["DEMO-CONTACT-003","DEMO-ONLY-tupad-payroll.xlsx","1990-01-15","demo.operator.01","Fictional Office Account 01"].some(value=>allScripts.includes(Buffer.from(value))))throw new Error("SYNTHETIC_DETAIL_BUNDLE_DISCLOSURE");
  process.stderr.write("R03_FIXTURE_BUILD ready\n");
  return {script,chunks,css,font};
}
