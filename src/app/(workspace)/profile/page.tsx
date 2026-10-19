import type { Metadata } from "next";
import { requirePageAccess } from "@/lib/auth/server";
import { ownProfileSummary } from "@/features/profile/service.server";
import { ProfileWorkspace } from "@/features/profile/profile-workspace";

export const metadata: Metadata = { title: "My Profile | e-PESO Mercedes" };
export default async function Page() {
  // Leaf guard as well as workspace layout. No client-supplied identity target.
  const context = await requirePageAccess();
  return <ProfileWorkspace account={ownProfileSummary(context)}/>;
}
