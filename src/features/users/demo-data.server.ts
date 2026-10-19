import "server-only";
import { PROGRAM_KEYS } from "@/db/catalog";
import { USER_ROLES, type DemoAccount } from "./model";

// Namespace is deliberately NOT an Auth/profile UUID. These are fictional UI
// records, not user identities, invitations or a second authentication store.
export const DEMO_ACCOUNTS: readonly DemoAccount[] = Object.freeze(Array.from({length:24},(_,index) => {
  const number=String(index+1).padStart(2,"0"), role=USER_ROLES[index % USER_ROLES.length];
  return Object.freeze({ id:`demo-user-${String(index+1).padStart(3,"0")}`, fullName:`Fictional Office Account ${number}`,
    username:`demo.operator.${number}`, role, accountStatus:index%3===0?"DISABLED" as const:"ACTIVE" as const,
    programs:Object.freeze(role==="SUPER_ADMIN"||index%7===0?[]:[PROGRAM_KEYS[index%PROGRAM_KEYS.length]]),version:1 });
}));
