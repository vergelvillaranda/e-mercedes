"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmationDialog } from "@/components/records/confirmation-dialog";
import type { CdspCapabilities } from "./capabilities";
import { archiveCdspParticipant, restoreCdspParticipant } from "./persistence/actions";
import type {
  CdspDeletedParticipantSummary,
  CdspParticipantSummary,
  CdspSchoolSummary,
} from "./persistence/participant-repository";

function fullName(participant: CdspParticipantSummary) {
  return [
    participant.firstName,
    participant.middleName,
    participant.surname,
    participant.suffix,
  ]
    .filter((value): value is string => Boolean(value))
    .join(" ");
}

function dateLabel(value: Date) {
  return value.toLocaleDateString("en-PH", { timeZone: "Asia/Manila" });
}

function queryHref(schoolId: string, search: string, page: number) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/cdsp/${schoolId}${query ? `?${query}` : ""}`;
}

export function CdspParticipantDirectory({
  school,
  participants,
  deletedParticipants,
  capabilities,
  search,
  page,
  total,
  loadError,
  trashLoadError,
}: {
  school: CdspSchoolSummary;
  participants: readonly CdspParticipantSummary[];
  deletedParticipants: readonly CdspDeletedParticipantSummary[];
  capabilities: CdspCapabilities;
  search: string;
  page: number;
  total: number;
  loadError: boolean;
  trashLoadError: boolean;
}) {
  const router = useRouter();
  const pageSize = 50;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-5">
      <PageHeader
        title={school.name}
        description="CDSP participants"
        breadcrumbs={[
          { label: "CDSP Schools", href: "/cdsp" },
          { label: school.name },
        ]}
        actions={
          capabilities.create ? (
            <Link
              href={`/cdsp/${school.id}/participants/new`}
              className={buttonVariants()}
            >
              Add participant
            </Link>
          ) : undefined
        }
      />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form action={`/cdsp/${school.id}`} method="get" className="flex flex-wrap items-end gap-2">
          <label className="grid min-w-56 gap-2 text-sm font-medium">
            Search by name
            <Input
              type="search"
              name="search"
              maxLength={120}
              defaultValue={search}
              placeholder="Enter a participant name"
            />
          </label>
          <Button type="submit" variant="outline">Search</Button>
          {search && (
            <Link href={`/cdsp/${school.id}`} className={buttonVariants({ variant: "ghost" })}>
              Clear
            </Link>
          )}
        </form>
        <Link href="/cdsp" className={buttonVariants({ variant: "outline" })}>
          Back to schools
        </Link>
      </div>
      {loadError ? (
        <p role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm">
          Participants could not be loaded. No sample records are displayed.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <caption className="sr-only">{school.name} participants</caption>
            <TableHeader>
              <TableRow>
                <TableHead>Full name</TableHead>
                <TableHead>Sex</TableHead>
                <TableHead>Contact number</TableHead>
                <TableHead>Barangay</TableHead>
                <TableHead>Date added</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {participants.map((participant) => (
                <TableRow key={participant.id}>
                  <TableCell className="font-medium">{fullName(participant)}</TableCell>
                  <TableCell>{participant.sex}</TableCell>
                  <TableCell>{participant.cellphone || participant.landline || "Not provided"}</TableCell>
                  <TableCell>{participant.barangay || "Not provided"}</TableCell>
                  <TableCell>{dateLabel(participant.createdAt)}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={`/cdsp/${school.id}/participants/${participant.id}`}
                        className={buttonVariants({ variant: "outline", size: "sm" })}
                      >
                        View
                      </Link>
                      {capabilities.update && (
                        <Link
                          href={`/cdsp/${school.id}/participants/${participant.id}/edit`}
                          className={buttonVariants({ variant: "outline", size: "sm" })}
                        >
                          Edit
                        </Link>
                      )}
                      {capabilities.archive && (
                        <ConfirmationDialog
                          allowed
                          destructive
                          intent="delete"
                          triggerLabel="Delete"
                          triggerVariant="outline"
                          title={`Move ${fullName(participant)} to Recently Deleted?`}
                          description="The participant will leave the active directory and can be restored by an authorized user."
                          confirmLabel="Delete participant"
                          pendingLabel="Deleting…"
                          successMessage={false}
                          onConfirm={async () => {
                            const result = await archiveCdspParticipant({
                              id: participant.id,
                              schoolId: school.id,
                              expectedVersion: participant.version,
                            });
                            if (!result.ok) throw new Error("CDSP participant was not deleted");
                            router.refresh();
                          }}
                        />
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {!participants.length && (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                    {search ? "No participants match this name." : "No participants have been added to this school."}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
      {!loadError && pageCount > 1 && (
        <nav className="flex items-center justify-between" aria-label="Participant pages">
          <p className="text-sm text-muted-foreground">
            Page {page} of {pageCount} · {total} participants
          </p>
          <div className="flex gap-2">
            <Link
              aria-disabled={page <= 1}
              tabIndex={page <= 1 ? -1 : undefined}
              className={buttonVariants({ variant: "outline", size: "sm" })}
              href={queryHref(school.id, search, Math.max(1, page - 1))}
            >
              Previous
            </Link>
            <Link
              aria-disabled={page >= pageCount}
              tabIndex={page >= pageCount ? -1 : undefined}
              className={buttonVariants({ variant: "outline", size: "sm" })}
              href={queryHref(school.id, search, Math.min(pageCount, page + 1))}
            >
              Next
            </Link>
          </div>
        </nav>
      )}
      {capabilities.restore && deletedParticipants.length > 0 && (
        <section className="space-y-3 rounded-xl border bg-card p-4" aria-label="Recently deleted participants">
          <div>
            <h2 className="font-semibold">Recently Deleted</h2>
            <p className="text-sm text-muted-foreground">
              Deleted participants are retained and can be restored.
            </p>
          </div>
          <ul className="divide-y">
            {deletedParticipants.map((participant) => (
              <li key={participant.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium">{fullName(participant)}</p>
                  {participant.deletedAt && (
                    <p className="text-sm text-muted-foreground">
                      Deleted {dateLabel(participant.deletedAt)}
                    </p>
                  )}
                </div>
                <ConfirmationDialog
                  allowed
                  intent="restore"
                  triggerLabel="Restore"
                  title={`Restore ${fullName(participant)}?`}
                  description="The participant will return to the active school directory."
                  confirmLabel="Restore participant"
                  pendingLabel="Restoring…"
                  successMessage={false}
                  onConfirm={async () => {
                    const result = await restoreCdspParticipant({
                      id: participant.id,
                      schoolId: school.id,
                      expectedVersion: participant.version,
                    });
                    if (!result.ok) throw new Error("CDSP participant was not restored");
                    router.refresh();
                  }}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
      {capabilities.restore && trashLoadError && (
        <p role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm">
          Recently deleted participants could not be loaded.
        </p>
      )}
    </div>
  );
}
