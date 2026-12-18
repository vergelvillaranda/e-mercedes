import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { requirePageAccess } from "@/lib/auth/server";
import { getCdspCapabilities } from "@/features/cdsp/capabilities";
import { CdspParticipantDetail } from "@/features/cdsp/cdsp-participant-detail";
import { getCdspPageService } from "@/features/cdsp/persistence/page-service.server";

export const dynamic = "force-dynamic";

export default async function ParticipantPage({
  params,
}: {
  params: Promise<{ schoolId: string; participantId: string }>;
}) {
  const context = await requirePageAccess("/cdsp");
  const capabilities = getCdspCapabilities(context);
  const { schoolId, participantId } = await params;
  let service;
  try {
    service = await getCdspPageService();
  } catch {
    return (
      <div className="space-y-4">
        <PageHeader title="CDSP participant" description="Record storage is unavailable." />
        <p role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm">
          The participant could not be verified.
        </p>
      </div>
    );
  }
  const [school, participant] = await Promise.all([
    service.getSchool(schoolId),
    service.getParticipant({ id: participantId, schoolId }),
  ]);
  if ((!school.ok && (school.error === "not_found" || school.error === "validation")) ||
      (!participant.ok && (participant.error === "not_found" || participant.error === "validation"))) notFound();
  if (!school.ok || !participant.ok) {
    return (
      <p role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm">
        The participant could not be loaded. No sample data is displayed.
      </p>
    );
  }
  return (
    <CdspParticipantDetail
      school={school.data}
      participant={participant.data}
      capabilities={capabilities}
    />
  );
}
