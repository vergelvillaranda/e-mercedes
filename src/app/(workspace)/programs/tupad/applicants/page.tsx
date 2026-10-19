import { requirePageAccess } from "@/lib/auth/server";
import { TupadManagementWorkspace } from "@/features/tupad/management/workspace";
export const metadata={title:"TUPAD Applicants"};
export default async function Page(){await requirePageAccess("/programs/tupad/applicants");return <TupadManagementWorkspace category="Applicants"/>;}
