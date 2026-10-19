import type { Metadata } from "next";
import { requirePageAccess } from "@/lib/auth/server";
import { getSyntheticDirectory } from "@/features/users/service.server";
import { UsersWorkspace } from "@/features/users/users-workspace";
export const metadata: Metadata = {title:"User Administration | e-PESO Mercedes"};
export default async function Page() {
  const context=await requirePageAccess("/administration/users");
  return <UsersWorkspace {...getSyntheticDirectory(context)}/>;
}
