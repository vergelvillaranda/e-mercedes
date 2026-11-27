"use client";
import {useEffect,useState,useRef,useTransition,useCallback,type ReactNode} from "react";
import {usePathname,useRouter} from "next/navigation";
import {WorkspaceLoading} from "./workspace-loading";
import {createBrowserSupabaseClient} from "@/lib/supabase/client";

/** Records remain in Next's private in-memory Router Cache, never browser storage.
 * Revisit payloads are gated by fresh server authorization, including Back/Forward.
 * router.refresh() after existing mutations invalidates the Router Cache globally. */
export function PrivateRouteCache({scope,children}:{scope:string;children:ReactNode}){
 // Filter/page parameters do not change route authorization. Their private payloads
 // remain separately keyed by Next's Router Cache and authorized on the server.
 const path=usePathname(),key=path,router=useRouter();
 const [verified,setVerified]=useState(''),[denied,setDenied]=useState(false),seen=useRef(new Map<string,number>()),lastFocus=useRef(0);
 const [pending,startTransition]=useTransition();
 const refresh=useCallback(()=>startTransition(()=>router.refresh()),[router]);
 useEffect(()=>{const controller=new AbortController();let active=true,revision=0;
  async function verify(revalidate=false){const attempt=++revision;try{const response=await fetch('/session-scope?path='+encodeURIComponent(path),{credentials:'same-origin',cache:'no-store',signal:controller.signal});const result=await response.json();if(!active||attempt!==revision)return;if(!response.ok){setDenied(true);refresh();return;}if(result.scope!==scope){seen.current.clear();setDenied(true);refresh();return;}setDenied(false);setVerified(key);const previous=seen.current.get(key);if(previous===undefined){if(seen.current.size>=24)seen.current.delete(seen.current.keys().next().value!);seen.current.set(key,Date.now());}else if(revalidate&&Date.now()-previous>=30000){seen.current.set(key,Date.now());refresh();}}catch{if(active&&attempt===revision&&!controller.signal.aborted)setDenied(true);}}
  // Freshness expiry alone never reloads directory data. Permission checks remain live.
  void verify(true);const focus=()=>{if(Date.now()-lastFocus.current<5000)return;lastFocus.current=Date.now();void verify(true);};window.addEventListener('focus',focus);window.addEventListener('online',focus);const timer=setInterval(()=>{if(document.visibilityState==='visible')void verify();},30000);
  const {data:{subscription}}=createBrowserSupabaseClient().auth.onAuthStateChange(event=>{if(event==='TOKEN_REFRESHED'){void verify();return;}if(['SIGNED_OUT','SIGNED_IN','USER_UPDATED'].includes(event)){revision++;setVerified('');seen.current.clear();refresh();if(event==='SIGNED_OUT')router.replace('/login');else void verify();}});
  return()=>{active=false;controller.abort();subscription.unsubscribe();clearInterval(timer);window.removeEventListener('focus',focus);window.removeEventListener('online',focus);};
 },[key,path,scope,router,refresh]);
 if(denied)return <div role="alert" className="rounded-xl border bg-card p-5">Access could not be verified. <button className="underline" onClick={()=>router.replace('/login')}>Sign in again</button></div>;
 if(verified!==key)return <WorkspaceLoading path={path}/>;
 return <>{pending&&<div role="status" aria-label="Refreshing records" className="fixed inset-x-0 top-0 z-50 h-0.5 animate-pulse bg-primary motion-reduce:animate-none"/>}{children}</>;
}
