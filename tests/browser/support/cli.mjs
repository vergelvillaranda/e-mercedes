// Local-only convenience wrapper. No credential/state/trace export commands.
import { spawnSync } from "node:child_process";
import path from "node:path";
const command=process.argv[2]||"open";
const args=process.argv.slice(3);
const allowed=["open","close","snapshot","find","click","press","resize","run-code"];
if(!allowed.includes(command)||args.some(x=>x.startsWith("--config")||x.startsWith("--session")||x.startsWith("--profile")||x==="--persistent"))throw new Error("R03 CLI command/config override refused.");
if(command==="open"&&args.length)throw new Error("R03 CLI target override refused.");
const cli=path.resolve("node_modules/@playwright/cli/playwright-cli.js");
const fixed=["-s=e-peso-r03",command,...(command==="open"?["--config","tests/browser/cli.config.json","http://127.0.0.1:4318/login"]:args)];
if(command!=="close"){
  const response=await fetch("http://127.0.0.1:4318/__r03/health",{redirect:"error",signal:AbortSignal.timeout(5000)});
  const health=await response.json();
  if(!response.ok||health.r03SyntheticOnly!==true||health.auth!=="mocked"||health.database!=="memory"||health.nextWireProtocol!==false)throw new Error("R03 synthetic fixture not verified; CLI refused.");
}
const result=spawnSync(process.execPath,[cli,...fixed],{stdio:"inherit",cwd:process.cwd()});
if(result.error){process.stderr.write("R03_CLI_EXECUTION_BLOCKED\n");process.exitCode=1;}else process.exitCode=result.status??1;
