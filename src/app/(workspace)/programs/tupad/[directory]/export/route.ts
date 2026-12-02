import { z } from "zod";
import { requireActiveProfile } from "@/lib/auth/server";
import { AccessError, assertProgramAccess } from "@/lib/auth/policy";
import { requireTupadActionOrigin } from "@/features/tupad/persistence/action-origin";
import { exportTupadDirectory } from "@/features/tupad/management/live-records.server";
import { managedName } from "@/features/tupad/management/model";
import { batchLabel } from "@/features/tupad/management/presentation";
import { tupadListQuery } from "@/features/tupad/management/read-model";
import { directoryCsv, directoryXlsx, type ExportCell } from "@/features/exports/encode";
import { directoryPdf } from "@/features/exports/directory-pdf";
import { reportingPeriod } from "@/features/dashboard/dates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const headers = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
  "X-Content-Type-Options": "nosniff",
};

async function readJson(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") throw new Error("INVALID_CONTENT_TYPE");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("INVALID_BODY");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8192) {
        await reader.cancel();
        throw new Error("REQUEST_LIMIT");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
}

export async function POST(request: Request, { params }: { params: Promise<{ directory: string }> }) {
  try {
    await requireTupadActionOrigin();
    const context = await requireActiveProfile();
    assertProgramAccess(context, "TUPAD", "tupad.export");
    const { directory: segment } = await params;
    if (segment !== "applicants" && segment !== "beneficiaries") throw new Error("INVALID_DIRECTORY");
    const directory = segment === "applicants" ? "Applicants" : "Beneficiaries";
    const input = z.strictObject({
      format: z.enum(["csv", "xlsx", "pdf"]),
      query: z.record(z.string(), z.unknown()),
    }).parse(await readJson(request));
    const query = tupadListQuery.parse({ ...input.query, directory, page: 1, pageSize: 50 });
    const records = await exportTupadDirectory(query, request.signal);
    const cells: ExportCell[][] = [
      ["Name", "TUPAD ID", "Directory", "Barangay", "Municipality", "Program Year", "Batch", "Application Decision", "Workflow Status", "Participation Type", "Days Worked", "Review Flag"],
      ...records.map(record => [
        managedName(record.values),
        record.values.tupadId,
        directory,
        record.values.barangay,
        record.values.municipality,
        record.year,
        batchLabel(record),
        record.applicationDecision ?? "Not recorded",
        record.workflowStatus ?? "Not recorded",
        record.participationKind,
        record.values.daysWorked,
        record.duplicateWarning ? "Review required" : "No recorded review flag",
      ]),
    ];
    const date = reportingPeriod().today;
    const filename = `TUPAD_${directory}_${date}.${input.format}`;
    const body = input.format === "pdf"
      ? await directoryPdf(cells, `TUPAD ${directory}`, date, 0)
      : input.format === "csv"
        ? Buffer.from(directoryCsv(cells))
        : directoryXlsx(cells);
    if (body.byteLength > 20 * 1024 * 1024) throw new Error("EXPORT_LIMIT");
    return new Response(new Uint8Array(body), {
      headers: {
        ...headers,
        "Content-Type": input.format === "pdf" ? "application/pdf" : input.format === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "X-Export-Records": String(records.length),
      },
    });
  } catch (error) {
    const status = error instanceof AccessError ? error.reason === "unauthenticated" ? 401 : 403 : 400;
    return Response.json({ error: "TUPAD export unavailable. Check export permission and filters." }, { status, headers });
  }
}
