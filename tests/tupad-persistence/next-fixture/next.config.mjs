import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { presentationFingerprint } from "../../dashboard/presentation-fingerprint.mjs";

const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(here,"../../..");
const webpack=createRequire(import.meta.url)("next/dist/compiled/webpack/webpack-lib");
if(process.env.TUPAD_ACTION_FIXTURE!=="isolated-only")throw new Error("ISOLATED_NEXT_OPT_IN_REQUIRED");
const sourceFingerprint=presentationFingerprint(root);

// Standalone TEST APP only, never imported by the application's next.config.ts.
// Compile the actual action/service/repository; replace only identity and the
// deliberately unbound DB connector, never authorization or data operations.
const config = {
  distDir:".next",
  outputFileTracingRoot:root,
  experimental:{cpus:1},
  webpack(config){
    config.plugins.push(new webpack.DefinePlugin({__E_PESO_PRESENTATION_FINGERPRINT__:JSON.stringify(sourceFingerprint)}));
    config.resolve.alias={...config.resolve.alias,
      "@/lib/auth/server$":path.join(here,"mock-auth.ts"),
      "@":path.join(root,"src"),
    };
    config.plugins.push(new webpack.NormalModuleReplacementPlugin(/^(?:\.\/action-runtime|@\/lib\/auth\/server)$/,resource=>{
      if(resource.context===path.join(root,"src/features/tupad/persistence"))resource.request=path.join(here,resource.request==="./action-runtime"?"runtime.ts":"mock-auth.ts");
      if(resource.context===path.join(root,"src/features/spes/persistence"))resource.request=path.join(here,resource.request==="./action-runtime"?"spes-runtime.ts":"spes-mock-auth.ts");
      if(resource.context===path.join(root,"src/features/livelihood/persistence"))resource.request=path.join(here,resource.request==="./action-runtime"?"livelihood-runtime.ts":"livelihood-mock-auth.ts");
      if(resource.context===path.join(root,"src/features/gip/persistence"))resource.request=path.join(here,resource.request==="./action-runtime"?"gip-runtime.ts":"gip-mock-auth.ts");
      if(resource.context===path.join(root,"src/features/arta/persistence"))resource.request=path.join(here,resource.request==="./action-runtime"?"arta-runtime.ts":"arta-mock-auth.ts");
      if(resource.context===path.join(root,"src/features/cdsp/persistence"))resource.request=path.join(here,resource.request==="./action-runtime"?"cdsp-runtime.ts":"cdsp-mock-auth.ts");
      if(resource.context===path.join(root,"src/features/ofw/persistence"))resource.request=path.join(here,resource.request==="./action-runtime"?"ofw-runtime.ts":"ofw-mock-auth.ts");
      if(resource.context===path.join(root,"src/features/tesda/persistence"))resource.request=path.join(here,resource.request==="./action-runtime"?"tesda-runtime.ts":"tesda-mock-auth.ts");
      if(resource.context===path.join(root,"src/features/job-seekers/persistence"))resource.request=path.join(here,resource.request==="./action-runtime"?"job-seekers-runtime.ts":"job-seekers-mock-auth.ts");
      if(resource.context===path.join(root,"src/features/job-referrals/persistence"))resource.request=path.join(here,resource.request==="./action-runtime"?"job-referrals-runtime.ts":"job-referrals-mock-auth.ts");
    }));
    return config;
  },
};
export default config;
