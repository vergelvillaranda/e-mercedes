import { z } from "zod";
import { requireUser } from "@/lib/auth/server";
import { getCdspActionDatabase } from "@/features/cdsp/persistence/action-runtime";
import { createCdspPersistenceService } from "@/features/cdsp/persistence/service";
import { directoryCsv, directoryXlsx, type ExportCell } from "@/features/exports/encode";
import { directoryPdf } from "@/features/exports/directory-pdf";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const requestSchema = z.strictObject({
  format: z.enum(["csv", "xlsx", "pdf"]),
  query: z.strictObject({ search: z.string().trim().max(240).default("") }),
});
const headers = {
  "Cache-Control": "private, no-store",
  "Vary": "Cookie",
  "X-Content-Type-Options": "nosniff",
};

export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");
    if (origin !== new URL(request.url).origin) return Response.json({ error: "Denied" }, { status: 403, headers });
    const input = requestSchema.parse(await request.json());
    const user = await requireUser();
    const service = createCdspPersistenceService({ db: await getCdspActionDatabase(), getVerifiedUser: async () => user });
    const result = await service.exportRecords(input.query);
    if (!result.ok) return Response.json({ error: "Export access could not be verified." }, { status: 403, headers });
    const cells: ExportCell[][] = [
      ["#", "Date", "School", "Participants"],
      ...result.data.map(row => [row.recordNumber, row.activityDate, row.school, row.participants ?? "Not specified"]),
    ];
    const date = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
    const filename = `CDSP_Schedule_${date}.${input.format}`;
    const body = input.format === "pdf" ? await directoryPdf(cells, "CDSP Schedule", date, 2)
      : input.format === "csv" ? Buffer.from(directoryCsv(cells)) : directoryXlsx(cells);
    if (body.byteLength > 20 * 1024 * 1024) return Response.json({ error: "Export is too large." }, { status: 413, headers });
    return new Response(new Uint8Array(body), {
      headers: {
        ...headers,
        "Content-Type": input.format === "pdf" ? "application/pdf"
          : input.format === "csv" ? "text/csv; charset=utf-8"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "X-Export-Records": String(result.data.length),
      },
    });
  } catch {
    return Response.json({ error: "Export access or filters could not be verified." }, { status: 403, headers });
  }
}
