import { requirePageAccess } from "@/lib/auth/server";
import { TupadManagementWorkspace } from "@/features/tupad/management/workspace";
export const metadata={title:"TUPAD Beneficiaries"};
export default async function Page(){await requirePageAccess("/programs/tupad/beneficiaries");return <TupadManagementWorkspace category="Beneficiaries"/>;}
