import "server-only";
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import type postgres from "postgres";
import { z } from "zod";
import type { TupadTransaction } from "../persistence/repository";
import { TupadPersistenceError } from "../persistence/errors";
import { FOUNDATION_RIGHTS } from "@/db/integration/candidates";
import { TUPAD_READONLY_RIGHTS } from "./runtime-privileges";
import type { DisposableTupadTarget, TupadColumnRights } from "./restricted-catalog";

export const BOUNDED_TUPAD_ROLES=Object.freeze({login:"epeso_tupad_login_v1",group:"epeso_tupad_readonly_v1",audit:"epeso_auth_writer_v1"});
export const TUPAD_AUTH_AUDIT_RIGHTS:Readonly<Record<string,TupadColumnRights>>=Object.freeze({
  "app.profiles":{select:["id","account_status"],update:["last_login_at"]},
  "app.audit_logs":{insert:[...FOUNDATION_RIGHTS.audit_logs.insert!]},
});
const entrySchema=z.object({kind:z.enum(["function","relation","native_large_object"]),schema:z.string().min(1).max(63),identity:z.string().min(1).max(2048),fingerprint:z.string().regex(/^[a-f0-9]{64}$/),extension:z.string().nullable(),extensionVersion:z.string().nullable()}).strict();
const manifestSchema=z.object({version:z.literal(1),serverVersion:z.number().int().min(170000).max(179999),entries:z.array(entrySchema).max(512)}).strict();
export type PublicExceptionManifest=z.infer<typeof manifestSchema>;
export type BoundedRuntimeApproval=Readonly<{manifest:PublicExceptionManifest;sha256:string}>;
const refuse=():never=>{throw new TupadPersistenceError("unavailable");};
const key=(entry:Pick<z.infer<typeof entrySchema>,"kind"|"identity">)=>entry.kind+":"+entry.identity;
const sorted=(entries:PublicExceptionManifest["entries"])=>[...entries].sort((a,b)=>key(a)<key(b)?-1:key(a)>key(b)?1:0);
export function publicExceptionDigest(value:PublicExceptionManifest){
  const m=manifestSchema.parse(value);
  return createHash("sha256").update(JSON.stringify({version:m.version,serverVersion:m.serverVersion,entries:sorted(m.entries)})).digest("hex");
}
export function validateBoundedRuntimeApproval(approval:BoundedRuntimeApproval){
  try{
    const m=manifestSchema.parse(approval.manifest);
    if(publicExceptionDigest(m)!==approval.sha256||new Set(m.entries.map(key)).size!==m.entries.length)refuse();
    for(const e of m.entries){
      if(e.kind==="native_large_object"){
        if(e.schema!=="pg_catalog"||!/^pg_catalog\.(?:lo_[a-z0-9_]+|loread|lowrite)\(/.test(e.identity)||/^pg_catalog\.lo_(?:import|export)\(/.test(e.identity)||e.extension!==null||e.extensionVersion!==null)refuse();
      }else if(e.schema.startsWith("pg_")||["app","drizzle","public","information_schema"].includes(e.schema)||!e.identity.startsWith(e.schema+"."))refuse();
      if(e.kind==="relation"&&(!e.extension||!e.extensionVersion))refuse();
      if(Boolean(e.extension)!==Boolean(e.extensionVersion))refuse();
    }
    return m;
  }catch{return refuse();}
}

/** Read-only CANDIDATE inspection, not an approval factory. No live baseline is
 * auto-accepted. Caller must supply an independently reviewed, pinned manifest.
 * Definitions never leave SQL: only hashes and nonsensitive object identities.
 * OIDs, full ACLs, schema metadata and extension versions are fingerprinted. */
export async function inspectPublicExceptionCandidates(tx:TupadTransaction):Promise<PublicExceptionManifest>{
  const [version]=await tx.execute(sql`SELECT current_setting('server_version_num')::int AS version`);
  const functions=await tx.execute(sql`SELECT CASE WHEN n.nspname='pg_catalog' THEN 'native_large_object' ELSE 'function' END AS kind,
    n.nspname AS schema,format('%I.%I(%s)',n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)) AS identity,
    e.extname AS extension,e.extversion AS "extensionVersion",
    encode(sha256(convert_to(jsonb_build_object('oid',p.oid,'owner',pg_get_userbyid(p.proowner),'owner_oid',p.proowner,
      'acl',(SELECT jsonb_agg(to_jsonb(a) ORDER BY a.grantee,a.grantor,a.privilege_type,a.is_grantable) FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a),
      'schema_oid',n.oid,'schema_owner',n.nspowner,'schema_acl',(SELECT jsonb_agg(to_jsonb(a) ORDER BY a.grantee,a.grantor,a.privilege_type,a.is_grantable) FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a),
      'definition',pg_get_functiondef(p.oid),'extension',e.extname,'extension_version',e.extversion)::text,'UTF8')),'hex') AS fingerprint
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    LEFT JOIN LATERAL(SELECT x.extname,x.extversion FROM pg_depend d JOIN pg_extension x ON x.oid=d.refobjid
      WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e' LIMIT 1)e ON true
    WHERE p.prokind IN('f','p') AND EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE')
    AND ((n.nspname !~ '^pg_' AND n.nspname<>'information_schema') OR (n.nspname='pg_catalog' AND (left(p.proname,3)='lo_' OR p.proname IN('loread','lowrite'))))`);
  const relations=await tx.execute(sql`SELECT 'relation' AS kind,n.nspname AS schema,format('%I.%I',n.nspname,c.relname) AS identity,
    e.extname AS extension,e.extversion AS "extensionVersion",
    encode(sha256(convert_to(jsonb_build_object('oid',c.oid,'owner',pg_get_userbyid(c.relowner),'owner_oid',c.relowner,
      'acl',(SELECT jsonb_agg(to_jsonb(a) ORDER BY a.grantee,a.grantor,a.privilege_type,a.is_grantable) FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a),
      'schema_oid',n.oid,'schema_owner',n.nspowner,'schema_acl',(SELECT jsonb_agg(to_jsonb(a) ORDER BY a.grantee,a.grantor,a.privilege_type,a.is_grantable) FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a),
      'kind',c.relkind,'options',c.reloptions,'access_method',c.relam,'tablespace',c.reltablespace,'replica_identity',c.relreplident,
      'persistence',c.relpersistence,'partition',c.relispartition,'partition_bound',pg_get_expr(c.relpartbound,c.oid),
      'parents',(SELECT jsonb_agg(i.inhparent ORDER BY i.inhseqno) FROM pg_inherits i WHERE i.inhrelid=c.oid),
      'rls',c.relrowsecurity,'force_rls',c.relforcerowsecurity,
      'view',CASE WHEN c.relkind IN('v','m') THEN pg_get_viewdef(c.oid,true) ELSE '' END,
      'columns',(SELECT jsonb_agg(jsonb_build_object('number',a.attnum,'name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'required',a.attnotnull,
        'identity',a.attidentity,'generated',a.attgenerated,'collation',a.attcollation,'acl',(SELECT jsonb_agg(to_jsonb(x) ORDER BY x.grantee,x.grantor,x.privilege_type,x.is_grantable) FROM aclexplode(a.attacl) x),'default',pg_get_expr(d.adbin,d.adrelid)) ORDER BY a.attnum)
        FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
      'constraints',(SELECT jsonb_agg(pg_get_constraintdef(k.oid,true) ORDER BY k.conname) FROM pg_constraint k WHERE k.conrelid=c.oid),
      'indexes',(SELECT jsonb_agg(pg_get_indexdef(i.indexrelid) ORDER BY i.indexrelid) FROM pg_index i WHERE i.indrelid=c.oid),
      'triggers',(SELECT jsonb_agg(jsonb_build_object('definition',pg_get_triggerdef(t.oid,true),'enabled',t.tgenabled) ORDER BY t.tgname) FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal),
      'rules',(SELECT jsonb_agg(pg_get_ruledef(r.oid,true) ORDER BY r.rulename) FROM pg_rewrite r WHERE r.ev_class=c.oid),
      'foreign',(SELECT jsonb_build_object('server',f.ftserver,'options',f.ftoptions) FROM pg_foreign_table f WHERE f.ftrelid=c.oid),
      'policies',(SELECT jsonb_agg(to_jsonb(p) ORDER BY p.policyname) FROM pg_policies p WHERE p.schemaname=n.nspname AND p.tablename=c.relname),
      'extension',e.extname,'extension_version',e.extversion)::text,'UTF8')),'hex') AS fingerprint
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    LEFT JOIN LATERAL(SELECT x.extname,x.extversion FROM pg_depend d JOIN pg_extension x ON x.oid=d.refobjid
      WHERE d.classid='pg_class'::regclass AND d.objid=c.oid AND d.deptype='e' LIMIT 1)e ON true
    WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema' AND c.relkind IN('r','p','v','m','f') AND
      (EXISTS(SELECT 1 FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE a.grantee=0)
      OR EXISTS(SELECT 1 FROM pg_attribute a CROSS JOIN LATERAL aclexplode(a.attacl) x WHERE a.attrelid=c.oid AND x.grantee=0))`);
  return manifestSchema.parse({version:1,serverVersion:version.version,entries:sorted([...functions,...relations] as PublicExceptionManifest["entries"])});
}

/** This implementation cannot target hosted SQL, regardless of a manifest.
 * The existing hosted TLS/identity configuration gates stay unchanged/unbound. */
export function assertIsolatedBoundedClient(client:postgres.Sql,target:DisposableTupadTarget,purpose:"read"|"audit"){
  if(purpose!=="read"&&purpose!=="audit")refuse();
  const role=purpose==="read"?BOUNDED_TUPAD_ROLES.login:BOUNDED_TUPAD_ROLES.audit;
  if(target.kind!=="disposable"||!/^t3_fixture_[a-f0-9]{10}$/.test(target.database)||!/^\/tmp\/e-peso-t3\.[A-Za-z0-9]+\/socket$/.test(target.socket)
    ||target.role!==role||client.options.user!==role||client.options.database!==target.database||client.options.path!==target.socket+"/.s.PGSQL.5432"||client.options.ssl!==false||client.options.prepare!==false)refuse();
}

/** Exact local contract gate. No generic role/membership allowlist, writes,
 * SET ROLE, provider fixups, env switch, cached verdict or privileged fallback. */
export async function verifyIsolatedBoundedCatalog(tx:TupadTransaction,target:DisposableTupadTarget,approval:BoundedRuntimeApproval,purpose:"read"|"audit"){
  if(purpose!=="read"&&purpose!=="audit")refuse();
  const manifest=validateBoundedRuntimeApproval(approval),names=Object.values(BOUNDED_TUPAD_ROLES),list=sql.join(names.map(n=>sql`${n}`),sql`, `);
  const expected=purpose==="read"?BOUNDED_TUPAD_ROLES.login:BOUNDED_TUPAD_ROLES.audit;
  const [identity]=await tx.execute(sql`SELECT current_database() AS database,current_user AS role,session_user AS login,current_setting('cluster_name') AS marker,
    inet_server_addr() IS NULL AS local,current_setting('listen_addresses') AS listen,current_setting('server_version_num')::int AS version`);
  if(target.kind!=="disposable"||!/^t3_fixture_[a-f0-9]{10}$/.test(target.database)||target.role!==expected||identity.database!==target.database||identity.role!==expected||identity.login!==expected
    ||identity.marker!=="epeso_t3_disposable"||identity.local!==true||identity.listen!==""||identity.version!==manifest.serverVersion)refuse();
  const roles=await tx.execute(sql`SELECT rolname,rolcanlogin,rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls,rolinherit FROM pg_roles WHERE rolname IN (${list}) ORDER BY rolname`);
  if(roles.length!==3||roles.some(r=>r.rolcanlogin!==(r.rolname!==BOUNDED_TUPAD_ROLES.group)||[r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolreplication,r.rolbypassrls,r.rolinherit].some(v=>v!==false)))refuse();
  const memberships=await tx.execute(sql`SELECT parent.rolname AS parent,child.rolname AS member,m.admin_option,m.inherit_option,m.set_option
    FROM pg_auth_members m JOIN pg_roles parent ON parent.oid=m.roleid JOIN pg_roles child ON child.oid=m.member
    WHERE parent.rolname IN (${list}) OR child.rolname IN (${list})`);
  if(memberships.length!==1||memberships[0].parent!==BOUNDED_TUPAD_ROLES.group||memberships[0].member!==BOUNDED_TUPAD_ROLES.login
    ||memberships[0].admin_option!==false||memberships[0].inherit_option!==true||memberships[0].set_option!==false)refuse();
  const [safe]=await tx.execute(sql`SELECT
    NOT EXISTS(SELECT 1 FROM pg_shdepend WHERE refclassid='pg_authid'::regclass AND refobjid IN(SELECT oid FROM pg_roles WHERE rolname IN (${list})) AND deptype='o') AS ownership,
    NOT EXISTS(SELECT 1 FROM pg_largeobject_metadata WHERE lomowner IN(SELECT oid FROM pg_roles WHERE rolname IN (${list}))) AS large_objects,
    NOT EXISTS(SELECT 1 FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a WHERE a.grantee IN(SELECT oid FROM pg_roles WHERE rolname IN (${list}))) AS future_grants,
    NOT EXISTS(SELECT 1 FROM pg_roles r CROSS JOIN pg_database d WHERE r.rolname IN (${list}) AND d.datallowconn AND has_database_privilege(r.oid,d.oid,'CONNECT') AND has_database_privilege(r.oid,d.oid,'CREATE,TEMP')) AS database_ddl,
    NOT EXISTS(SELECT 1 FROM pg_roles r CROSS JOIN pg_namespace n WHERE r.rolname IN (${list}) AND
      (has_schema_privilege(r.oid,n.oid,'CREATE') OR (n.nspname !~ '^pg_' AND n.nspname NOT IN('app','public','information_schema') AND has_schema_privilege(r.oid,n.oid,'USAGE')))) AS schema_boundary,
    NOT EXISTS(SELECT 1 FROM pg_roles r CROSS JOIN pg_class c WHERE r.rolname IN (${list}) AND CASE WHEN c.relkind='S' THEN has_sequence_privilege(r.oid,c.oid,'USAGE,SELECT,UPDATE') ELSE false END) AS sequences,
    NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN('anon','authenticated','service_role','authenticator') AND has_schema_privilege(oid,'app','USAGE,CREATE')) AS api`);
  if(!safe||Object.values(safe).some(v=>v!==true))refuse();
  const actual=await inspectPublicExceptionCandidates(tx);
  if(publicExceptionDigest(actual)!==approval.sha256)refuse();
  const exceptionMap=new Map(manifest.entries.map(e=>[key(e),e]));
  for(const principal of names){
    const rights=principal===BOUNDED_TUPAD_ROLES.audit?TUPAD_AUTH_AUDIT_RIGHTS:TUPAD_READONLY_RIGHTS;
    const [usage]=await tx.execute(sql`SELECT has_schema_privilege(${principal},'app','USAGE') AS allowed`);if(usage.allowed!==true)refuse();
    const functions=await tx.execute(sql`SELECT CASE WHEN n.nspname='pg_catalog' THEN 'native_large_object' ELSE 'function' END AS kind,n.nspname AS schema,
      format('%I.%I(%s)',n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)) AS identity,
      has_schema_privilege(${principal},n.oid,'USAGE') AS usable,has_function_privilege(${principal},p.oid,'EXECUTE WITH GRANT OPTION') AS grantable
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE has_function_privilege(${principal},p.oid,'EXECUTE') AND
      ((n.nspname !~ '^pg_' AND n.nspname<>'information_schema') OR (n.nspname='pg_catalog' AND(left(p.proname,3)='lo_' OR p.proname IN('loread','lowrite'))))`);
    for(const f of functions)if(!exceptionMap.has(`${f.kind}:${f.identity}`)||f.grantable!==false||(f.kind!=="native_large_object"&&f.usable!==false))refuse();
    const columns=await tx.execute(sql`SELECT n.nspname||'.'||c.relname AS relation,format('%I.%I',n.nspname,c.relname) AS identity,a.attname AS column,p.name AS privilege,
      has_schema_privilege(${principal},n.oid,'USAGE') AS usable,has_column_privilege(${principal},c.oid,a.attnum,p.name) AS allowed,
      has_column_privilege(${principal},c.oid,a.attnum,p.name||' WITH GRANT OPTION') AS grantable,
      (EXISTS(SELECT 1 FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) x WHERE x.grantee=0 AND x.privilege_type='SELECT')
      OR EXISTS(SELECT 1 FROM aclexplode(a.attacl) x WHERE x.grantee=0 AND x.privilege_type='SELECT')) AS public_select
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid
      CROSS JOIN(VALUES('SELECT'),('INSERT'),('UPDATE'),('REFERENCES')) p(name)
      WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema' AND c.relkind IN('r','p','v','m','f') AND a.attnum>0 AND NOT a.attisdropped`);
    const seen=new Set<string>();
    for(const c of columns){
      const exception=exceptionMap.has(`relation:${c.identity}`);
      if(exception&&c.usable!==false)refuse();
      const expected=rights[String(c.relation)]?.[String(c.privilege).toLowerCase() as keyof TupadColumnRights]?.includes(String(c.column))
        ??(exception&&c.privilege==='SELECT'&&c.public_select===true);
      if(c.allowed!==expected||c.grantable!==false)refuse();
      if(expected)seen.add(`${c.relation}:${c.privilege}:${c.column}`);
    }
    for(const [table,matrix]of Object.entries(rights))for(const [privilege,cols]of Object.entries(matrix))for(const col of cols)if(!seen.has(`${table}:${privilege.toUpperCase()}:${col}`))refuse();
    const wide=await tx.execute(sql`SELECT format('%I.%I',n.nspname,c.relname) AS identity,
      has_table_privilege(${principal},c.oid,'SELECT') AS read,has_table_privilege(${principal},c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') AS other,
      has_table_privilege(${principal},c.oid,'SELECT WITH GRANT OPTION') AS grantable
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema' AND c.relkind IN('r','p','v','m','f')`);
    if(wide.some(w=>w.other!==false||w.grantable!==false||(w.read===true&&!exceptionMap.has(`relation:${w.identity}`))))refuse();
  }
}
