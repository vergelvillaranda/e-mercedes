import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { requirePageAccess } from "@/lib/auth/server";
import { getCdspCapabilities } from "@/features/cdsp/capabilities";
import { CdspParticipantDirectory } from "@/features/cdsp/cdsp-participant-directory";
import { getCdspPageService } from "@/features/cdsp/persistence/page-service.server";
import type {
  CdspDeletedParticipantSummary,
  CdspParticipantSummary,
} from "@/features/cdsp/persistence/participant-repository";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function validPage(value: string | string[] | undefined) {
  const parsed = Number(firstValue(value));
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 10000 ? parsed : 1;
}

function Unavailable() {
  return (
    <div className="space-y-4">
      <PageHeader title="CDSP participants" description="School records could not be verified." />
      <p role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm">
        CDSP records could not be loaded. No sample data is displayed.
      </p>
    </div>
  );
}

export default async function SchoolPage({
  params,
  searchParams,
}: {
  params: Promise<{ schoolId: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const context = await requirePageAccess("/cdsp");
  const capabilities = getCdspCapabilities(context);
  const [{ schoolId }, query] = await Promise.all([params, searchParams]);
  const search = firstValue(query.search).trim().slice(0, 120);
  const page = validPage(query.page);

  let service;
  try {
    service = await getCdspPageService();
  } catch {
    return <Unavailable />;
  }

  const schoolResult = await service.getSchool(schoolId);
  if (!schoolResult.ok) {
    if (schoolResult.error === "not_found" || schoolResult.error === "validation") notFound();
    return <Unavailable />;
  }

  const [participantsResult, deletedResult] = await Promise.all([
    service.listParticipants({ schoolId, search, page, pageSize: 50 }),
    capabilities.restore
      ? service.listDeletedParticipants(schoolId)
      : Promise.resolve({ ok: true as const, data: [] as CdspDeletedParticipantSummary[] }),
  ]);
  const participants: readonly CdspParticipantSummary[] =
    participantsResult.ok ? participantsResult.data.rows : [];
  const deletedParticipants: readonly CdspDeletedParticipantSummary[] =
    deletedResult.ok ? deletedResult.data : [];
  return (
    <CdspParticipantDirectory
      school={schoolResult.data}
      participants={participants}
      deletedParticipants={deletedParticipants}
      capabilities={capabilities}
      search={search}
      page={page}
      total={participantsResult.ok ? participantsResult.data.total : 0}
      loadError={!participantsResult.ok}
      trashLoadError={!deletedResult.ok}
    />
  );
}
