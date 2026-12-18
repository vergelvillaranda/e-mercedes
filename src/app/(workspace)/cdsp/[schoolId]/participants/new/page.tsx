import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { requireProgramAccess } from "@/lib/auth/server";
import { getCdspPageService } from "@/features/cdsp/persistence/page-service.server";
import { CdspParticipantForm } from "@/features/cdsp/cdsp-participant-form";

export const dynamic = "force-dynamic";

export default async function NewParticipantPage({
  params,
}: {
  params: Promise<{ schoolId: string }>;
}) {
  await requireProgramAccess("CDSP", "cdsp.create");
  const { schoolId } = await params;
  let service;
  try {
    service = await getCdspPageService();
  } catch {
    return (
      <div className="space-y-4">
        <PageHeader title="Add participant" description="CDSP storage is unavailable." />
        <p role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm">
          The school could not be verified. No record was created.
        </p>
      </div>
    );
  }
  const school = await service.getSchool(schoolId);
  if (!school.ok) {
    if (school.error === "not_found" || school.error === "validation") notFound();
    return (
      <p role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm">
        The school could not be verified. No record was created.
      </p>
    );
  }
  return <CdspParticipantForm schoolId={schoolId} schoolName={school.data.name} />;
}
