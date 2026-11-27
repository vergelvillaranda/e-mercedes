import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import ts from 'typescript';
const code=ts.transpileModule(fs.readFileSync('src/components/layout/private-route-cache.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
function fixture(scope='A',record='PRIVATE_A'){
 let states=[],index=0,effect,auth,focus,timer;let now=100000;const requests=[],refreshes=[];
 const router={refresh:()=>refreshes.push(true),replace:()=>{}};
 const react={useState:init=>{const i=index++;states[i]??=typeof init==='function'?init():init;return [states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v;}];},useRef:init=>{const i=index++;return states[i]??=( {current:init});},useEffect:fn=>{effect??=fn;},useTransition:()=>[false,fn=>fn()],useCallback:fn=>fn};
 const sandbox={exports:{},require:name=>name==='react'?react:name==='react/jsx-runtime'?{jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props}),Fragment:'fragment'}:name==='next/navigation'?{usePathname:()=>'/dashboard',useSearchParams:()=>new URLSearchParams(),useRouter:()=>router}:name.includes('supabase/client')?{createBrowserSupabaseClient:()=>({auth:{onAuthStateChange:fn=>{auth=fn;return {data:{subscription:{unsubscribe(){}}}};}}})}:{Skeleton:'skeleton'},URLSearchParams,AbortController,fetch:()=>new Promise((resolve,reject)=>requests.push({resolve,reject})),window:{addEventListener:(name,fn)=>{if(name==='focus')focus=fn;},removeEventListener(){}},document:{visibilityState:'visible'},Date:{now:()=>now},setInterval:fn=>{timer=fn;return 1;},clearInterval(){}};
 vm.runInNewContext(code,sandbox);const render=()=>{index=0;return JSON.stringify(sandbox.exports.PrivateRouteCache({scope,children:record}));};render();effect();
 const response=(i,value=scope)=>requests[i].resolve({ok:true,json:async()=>({scope:value})});
 return {render,requests,response,auth:event=>auth(event),focus:()=>focus(),timer:()=>timer(),advance:ms=>{now+=ms;},refreshes};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('a late authorization response cannot expose the previous account after sign-out',async()=>{const f=fixture();f.auth('SIGNED_OUT');f.response(0);await tick();assert.ok(!f.render().includes('PRIVATE_A'));});
test('an older failed check cannot replace a newer authorized result',async()=>{const f=fixture();f.focus();f.response(1);await tick();assert.ok(f.render().includes('PRIVATE_A'));f.requests[0].reject(Error('old request'));await tick();assert.ok(f.render().includes('PRIVATE_A'));});
test('permission-scope changes hide cached records and request invalidation',async()=>{const f=fixture();f.response(0,'NEW_PERMISSIONS');await tick();assert.ok(!f.render().includes('PRIVATE_A'));assert.ok(f.refreshes.length);});
test('a replacement account starts hidden until its own scope is validated',async()=>{const f=fixture('B','PRIVATE_B');assert.ok(!f.render().includes('PRIVATE_B'));f.response(0);await tick();assert.ok(f.render().includes('PRIVATE_B'));assert.ok(!f.render().includes('PRIVATE_A'));});

test('security polling retains verified rows without reloading expired directory data',async()=>{const f=fixture();f.response(0);await tick();f.advance(31000);f.timer();assert.ok(f.render().includes('PRIVATE_A'));f.response(1);await tick();assert.ok(f.render().includes('PRIVATE_A'));assert.equal(f.refreshes.length,0);});
test('stale focus revalidates once and rapid focus events are throttled',async()=>{const f=fixture();f.response(0);await tick();f.advance(31000);f.focus();f.focus();assert.equal(f.requests.length,2);f.response(1);await tick();assert.equal(f.refreshes.length,1);assert.ok(f.render().includes('PRIVATE_A'));});
test('a background permission change removes private rows and invalidates routes',async()=>{const f=fixture();f.response(0);await tick();f.timer();f.response(1,'REVOKED_SCOPE');await tick();assert.ok(!f.render().includes('PRIVATE_A'));assert.equal(f.refreshes.length,1);});
