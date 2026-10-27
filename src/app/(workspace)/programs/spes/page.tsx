import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { redirect } from "next/navigation";

export const metadata = getModuleMetadata("/programs/spes");

export default async function Page() {
  await requirePageAccess("/programs/spes");
  redirect("/programs/spes/beneficiaries");
}
