import { z } from "zod";
import { requireActiveProfile } from "@/lib/auth/server";
import { AccessError, assertPermission } from "@/lib/auth/policy";
import { requireTupadActionOrigin } from "@/features/tupad/persistence/action-origin";
import { exportOfficeCalendar } from "@/features/dashboard/calendar.server";
import { reportingPeriod } from "@/features/dashboard/dates";
import { directoryCsv, directoryXlsx, type ExportCell } from "@/features/exports/encode";
import { directoryPdf } from "@/features/exports/directory-pdf";
import { CALENDAR_EXPORT_QUERY } from "@/features/dashboard/calendar-model";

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

export async function POST(request: Request) {
  try {
    await requireTupadActionOrigin();
    const context = await requireActiveProfile();
    assertPermission(context, "dashboard.view");
    const input = z.strictObject({
      format: z.enum(["csv", "xlsx", "pdf"]),
      query: CALENDAR_EXPORT_QUERY,
    }).parse(await readJson(request));
    const records = await exportOfficeCalendar(context, input.query);
    const cells: ExportCell[][] = [
      ["Title", "Category", "Start Date", "Start Time (Asia/Manila)", "End Date", "End Time (Asia/Manila)", "Location", "Organizer", "Description"],
      ...records.map(record => [
        record.title,
        record.type,
        record.date,
        record.time,
        record.endDate || "Not recorded",
        record.endTime || "Not recorded",
        record.location || "Not recorded",
        record.organizer || "Not recorded",
        record.description || "Not recorded",
      ]),
    ];
    const date = reportingPeriod().today;
    const filename = `CALENDAR_Activities_${date}.${input.format}`;
    const body = input.format === "pdf"
      ? await directoryPdf(cells, "Calendar Activities", date, 0)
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
    return Response.json({ error: "Calendar export unavailable. Check access and filters." }, { status, headers });
  }
}
