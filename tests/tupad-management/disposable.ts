/** Fresh task-owned Podman storage, container and volume. Existing graphroot is
 * read only as a cached PUBLIC IMAGE source through containers/storage, avoiding
 * libpod's stale boot state without resetting, renaming or deleting old state. */
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, rmSync, statfsSync, writeFileSync } from "node:fs";
import postgres from "postgres";
import path from "node:path";

const image="589f742565e4f6d22149176b032974f55f8201a8a37b71ed587ec5c6902e689f";
const cached="containers-storage:[vfs@/home/vergelvillaranda/e-peso-mercedes-isolated-db/LP-2026-10-14-9kTimlx0/storage+/home/vergelvillaranda/e-peso-mercedes-isolated-db/LP-2026-10-14-9kTimlx0/run]"+image;
export async function createT3Disposable(){
  if(!["--isolated-tupad-t3","--isolated-tupad-t3 --next-actions","--isolated-tupad-t3 --read-adapter"].includes(process.argv.slice(2).join(" "))||process.cwd()!=="/home/vergelvillaranda/e-peso-mercedes")throw new Error("ISOLATION_OPT_IN_REQUIRED");
  const space=statfsSync(process.cwd());if(space.bavail*space.bsize<5000*1024*1024)throw new Error("ISOLATED_DISK_CAPACITY_REQUIRED");
  const artifacts=path.join(process.cwd(),".r03-artifacts");
  if(!existsSync(artifacts))mkdirSync(artifacts,{mode:0o700});
  if(lstatSync(artifacts).isSymbolicLink())throw new Error("ISOLATED_ARTIFACT_ROOT_REFUSED");
  execFileSync("git",["check-ignore","-q",".r03-artifacts/t3-pg.probe"],{stdio:"ignore"});
  const storageDirectory=mkdtempSync(path.join(artifacts,"t3-pg."));chmodSync(storageDirectory,0o700);
  const directory=mkdtempSync("/tmp/e-peso-t3.");chmodSync(directory,0o700);
  const suffix=randomBytes(5).toString("hex"),container="e-peso-t3-"+suffix,volume="e-peso-t3-data-"+suffix;
  const socket=directory+"/socket";
  for(const name of ["run","tmp","xdg","socket"])mkdirSync(directory+"/"+name,{mode:name==="socket"?0o777:0o700});chmodSync(socket,0o777);
  writeFileSync(directory+"/hba.conf","local all postgres trust\nlocal all all scram-sha-256\nhost all all 0.0.0.0/0 reject\nhost all all ::0/0 reject\n",{mode:0o644});
  const env:NodeJS.ProcessEnv={NODE_ENV:"test",XDG_RUNTIME_DIR:directory+"/xdg"};for(const key of ["PATH","HOME","USER","LOGNAME","LANG"])if(process.env[key])env[key]=process.env[key];
  const base=["--remote=false","--root",storageDirectory+"/graph","--runroot",directory+"/run","--tmpdir",directory+"/tmp","--storage-driver","vfs","--events-backend","none"];
  const command=(file:string,args:string[])=>{
    try{return execFileSync(file,args,{encoding:"utf8",env,stdio:["ignore","pipe","pipe"],timeout:120000}).trim();}
    catch(error){
      // This stage has only a cached PUBLIC image and no DB/users/credentials.
      // Permit a bounded software/storage diagnostic here, never SQL/runtime errors.
      if(stage==="LOAD0")process.stderr.write(JSON.stringify({publicImageLoadDiagnostic:String((error as {stderr?:unknown}).stderr??"").slice(-1800)})+"\n");
      throw error;
    }
  };
  const pod=(args:string[])=>command("/usr/bin/podman",[...base,...args]);
  const inspect=()=>JSON.parse(pod(["inspect",container]))[0];
  let volumeCreated=false,created=false,imageLoaded=false,stage="IMAGE";
  const clients:ReturnType<typeof postgres>[]=[];
  async function cleanup(){
    for(const client of clients)await client.end({timeout:2}).catch(()=>{});
    if(created){const info=inspect();if(info.Config.Labels["epeso.t3"]!==suffix||info.Image!==image||info.HostConfig.NetworkMode!=="none")throw new Error("OWNED_CLEANUP_REFUSED");if(info.State.Running)pod(["stop","--time","5",container]);pod(["rm",container]);created=false;}
    if(volumeCreated){const info=JSON.parse(pod(["volume","inspect",volume]))[0];if(info.Labels["epeso.t3"]!==suffix)throw new Error("OWNED_VOLUME_CLEANUP_REFUSED");pod(["volume","rm",volume]);volumeCreated=false;}
    if(imageLoaded){pod(["image","rm",image]);imageLoaded=false;}
    const stat=lstatSync(directory),storageStat=lstatSync(storageDirectory);if(!/^\/tmp\/e-peso-t3\.[A-Za-z0-9]+$/.test(directory)||stat.isSymbolicLink()||stat.uid!==process.getuid?.()||!/^t3-pg\.[A-Za-z0-9]+$/.test(path.basename(storageDirectory))||path.dirname(storageDirectory)!==artifacts||storageStat.isSymbolicLink()||storageStat.uid!==process.getuid?.())throw new Error("OWNED_DIRECTORY_CLEANUP_REFUSED");
    // VFS image layers can be owned by subordinate container UIDs. Remove only
    // this validated task directory through its own user namespace, never the
    // retained image source/graphroot or a caller-supplied path.
    pod(["unshare","/usr/bin/rm","-rf","--",directory,storageDirectory]);
    // containers/storage can recreate lock-file scaffolding while the namespace
    // helper shuts down. Once it has exited, remove those task-owned remnants.
    rmSync(directory,{recursive:true,force:true});rmSync(storageDirectory,{recursive:true,force:true});
    if(existsSync(directory)||existsSync(storageDirectory))throw new Error("OWNED_CLEANUP_INCOMPLETE");
  }
  try{
    command("/usr/bin/skopeo",["copy",cached,"docker-archive:"+storageDirectory+"/postgres.tar:postgres:t3-local"]);
    stage="LOAD0";
    pod(["load","--input",storageDirectory+"/postgres.tar"]);imageLoaded=true;
    stage="ID000";
    if(JSON.parse(pod(["image","inspect",image]))[0].Id.replace(/^sha256:/,"")!==image)throw new Error("IMAGE_IDENTITY_REFUSED");
    stage="VOL00";pod(["volume","create","--label","epeso.t3="+suffix,volume]);volumeCreated=true;
    stage="MAKE0";
    pod(["create","--pull","never","--name",container,"--label","epeso.t3="+suffix,"--network","none","--cgroups","disabled","--security-opt","label=disable","--log-driver","none",
      "--mount",`type=volume,src=${volume},dst=/var/lib/postgresql/data`,"--mount",`type=bind,src=${socket},dst=/socket`,"--mount",`type=bind,src=${directory}/hba.conf,dst=/t3_hba,ro=true`,
      "--env","POSTGRES_HOST_AUTH_METHOD=trust",image,"postgres","-c","cluster_name=epeso_t3_disposable","-c","listen_addresses=","-c","unix_socket_directories=/socket,/var/run/postgresql","-c","hba_file=/t3_hba","-c","log_statement=none","-c","log_min_error_statement=panic"]);created=true;
    const info=inspect();if(info.HostConfig.NetworkMode!=="none"||Object.keys(info.HostConfig.PortBindings??{}).length||info.Image!==image||info.Mounts.length!==3||info.Config.Labels["epeso.t3"]!==suffix)throw new Error("CONTAINER_ISOLATION_REFUSED");
    stage="START";pod(["start",container]);
    // Image entrypoint starts a temporary init server before exec'ing the final
    // postmaster. A socket alone is NOT readiness: that temporary server exits.
    let finalServer=false;
    for(let n=0;n<150;n++){
      try{if(pod(["exec",container,"cat","/proc/1/comm"])==="postgres"&&existsSync(socket+"/.s.PGSQL.5432")){finalServer=true;break;}}catch{/* Owned entrypoint still starting. */}
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    if(!finalServer)throw new Error("POSTGRES_STARTUP_FAILED");
    const database="t3_fixture_"+suffix,owner="t3_owner_"+suffix,runtime="t3_runtime_"+suffix,ownerPassword=randomBytes(32).toString("hex"),runtimePassword=randomBytes(32).toString("hex");
    function connect(username:string,password:string,db=database){
      if(!["postgres",owner,runtime].includes(username)||!["postgres",database].includes(db))throw new Error("CONNECTION_TARGET_REFUSED");
      const client=postgres({host:socket,database:db,username,password,ssl:false,prepare:false,max:1,connect_timeout:3,idle_timeout:5,debug:false,onnotice(){},connection:{application_name:"epeso-t3-synthetic",TimeZone:"UTC",statement_timeout:10000,lock_timeout:3000}});clients.push(client);return client;
    }
    stage="CONN0";const bootstrap=connect("postgres","","postgres");
    const [target]=await bootstrap`SELECT current_setting('cluster_name') AS marker,inet_server_addr() IS NULL AS local,current_setting('listen_addresses') AS listen`;
    const databases=await bootstrap`SELECT datname FROM pg_database ORDER BY datname`;
    if(target.marker!=="epeso_t3_disposable"||!target.local||target.listen!==""||JSON.stringify(databases.map(row=>row.datname))!==JSON.stringify(["postgres","template0","template1"]))throw new Error("FRESH_CLUSTER_IDENTITY_REFUSED");
    stage="ROLES";await bootstrap.unsafe("SET log_statement='none'; SET log_min_error_statement='panic'");
    await bootstrap.unsafe(`CREATE ROLE ${owner} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD '${ownerPassword}'`);
    await bootstrap.unsafe(`CREATE ROLE ${runtime} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD '${runtimePassword}'`);
    for(const role of ["anon","authenticated","service_role","authenticator"])await bootstrap.unsafe(`CREATE ROLE ${role} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT`);
    stage="DB000";await bootstrap.unsafe(`CREATE DATABASE ${database} OWNER ${owner}`);
    // Only the demonstrably fresh disposable cluster, not shared provider ACLs.
    stage="GLOBL";await bootstrap.unsafe("REVOKE ALL ON DATABASE postgres,template0,template1 FROM PUBLIC");
    const maintenance=connect(owner,ownerPassword);
    stage="ACL00";await maintenance.unsafe(`REVOKE ALL ON DATABASE ${database} FROM PUBLIC; GRANT CONNECT ON DATABASE ${database} TO ${runtime}; REVOKE ALL ON SCHEMA public FROM PUBLIC`);
    return {maintenance,bootstrap,runtimeA:connect(runtime,runtimePassword),runtimeB:connect(runtime,runtimePassword),runtime,runtimePassword,socket,owner,database,cleanup};
  }catch(error){
    const pgCode=(error as {code?:string})?.code;
    if(/^[A-Z0-9_]{1,40}$/.test(pgCode??""))process.stderr.write(JSON.stringify({disposableStage:stage,sanitizedCode:pgCode})+"\n");
    try{await cleanup();}catch{process.stderr.write("T3_OWNED_RESOURCE_CLEANUP_REQUIRES_REVIEW\n");}throw Object.assign(new Error("Disposable startup failed; details withheld"),{code:stage});
  }
}
