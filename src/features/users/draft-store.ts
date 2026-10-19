import { USER_DRAFT_REPLY, type DemoAccount, type UserDraft, type UsersCapabilities } from "./model";

/** Tab-local planning queue, not users/profiles/Auth storage. Client checks are
 * presentation only: every review must pass the server boundary separately. */
export function createUserDraftStore(records: readonly DemoAccount[]) {
  const targets=new Map(records.map(row=>[row.id,{...row}]));
  let drafts:readonly UserDraft[]=Object.freeze([]);const serverSnapshot=drafts;
  const submissions=new Set<string>(),listeners=new Set<()=>void>();
  return {getSnapshot:()=>drafts,getServerSnapshot:()=>serverSnapshot,
    subscribe:(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);};},
    stage:(input:unknown,capabilities:UsersCapabilities):{ok:boolean;reason?:string}=>{
      const parsed=USER_DRAFT_REPLY.safeParse(input);if(!parsed.success)return {ok:false,reason:"invalid"};
      const value=parsed.data,operation=value.change.operation;
      const target=targets.get(value.targetId);
      if(!target||target.role==="SUPER_ADMIN"||target.version!==value.targetVersion||operation==="disable-draft"&&target.accountStatus!=="ACTIVE")return {ok:false,reason:"invalid"};
      if(!capabilities.view||!(operation==="profile-draft"?capabilities.profileDraft:operation==="role-draft"?capabilities.roleDraft:capabilities.disableDraft))return {ok:false,reason:"forbidden"};
      const nonce=value.submissionId.toLowerCase();if(submissions.has(nonce)||submissions.size>=128)return {ok:false,reason:"conflict"};
      const matching=(draft:UserDraft)=>draft.targetId===value.targetId&&draft.change.operation===operation;
      if(!drafts.some(matching)&&drafts.length>=32)return {ok:false,reason:"conflict"};
      submissions.add(nonce);const saved=Object.freeze({...value,change:Object.freeze({...value.change})});
      drafts=Object.freeze([...drafts.filter(draft=>!matching(draft)),saved]);listeners.forEach(listener=>listener());return {ok:true};
    }};
}
