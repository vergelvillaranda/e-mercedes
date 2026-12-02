import PDFDocument from "pdfkit";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ExportCell } from "./encode";

const MAX_PDF_BYTES = 20 * 1024 * 1024;

/** Server-side, in-memory PDF for authorized directory exports. */
export async function directoryPdf(rows: ExportCell[][], title: string, date: string, identityColumn = 1) {
  if (!rows.length) throw new Error("EXPORT_HEADERS_REQUIRED");
  const fonts = path.join(process.cwd(), "src/features/exports/fonts");
  const doc = new PDFDocument({
    size: "A4",
    margin: 36,
    bufferPages: true,
    font: path.join(fonts, "LiberationSans-Regular.ttf"),
    info: { Title: title, Author: "E-Peso Mercedes" },
  });
  doc.registerFont("Regular", readFileSync(path.join(fonts, "LiberationSans-Regular.ttf")));
  doc.registerFont("Bold", readFileSync(path.join(fonts, "LiberationSans-Bold.ttf")));

  const chunks: Buffer[] = [];
  let size = 0;
  const output = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_PDF_BYTES) {
        doc.destroy(new Error("EXPORT_LIMIT"));
        return;
      }
      chunks.push(chunk);
    });
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  try {
    const width = doc.page.width - 72;
    const bottom = doc.page.height - 50;
    const heading = () => {
      doc.font("Bold").fontSize(16).fillColor("#234a70").text(title.slice(0, 120), 36, 30, { width });
      doc.font("Regular").fontSize(9).fillColor("#475569")
        .text(`${date} | ${rows.length - 1} authorized filtered records | Confidential`, 36, 54, { width });
      doc.moveTo(36, 73).lineTo(36 + width, 73).strokeColor("#b9d9eb").stroke();
      doc.y = 88;
    };
    const nextPage = () => {
      doc.addPage();
      heading();
    };

    heading();
    if (rows.length === 1) doc.font("Regular").fontSize(11).text("No records match the selected filters.");
    for (let index = 1; index < rows.length; index++) {
      const record = rows[index];
      const identity = record[identityColumn] ?? record[0] ?? `Record ${index}`;
      if (doc.y + 28 > bottom) nextPage();
      doc.font("Bold").fontSize(11).fillColor("#234a70").text(`${index}. ${String(identity)}`, 36, doc.y, { width });
      doc.y += 8;

      for (let field = 0; field < rows[0].length; field++) {
        const label = String(rows[0][field] ?? `Field ${field + 1}`);
        const value = String(record[field] ?? "Not recorded");
        if (value.length > 8000) throw new Error("EXPORT_FIELD_LIMIT");
        const text = `${label}: ${value}`;
        const height = doc.heightOfString(text, { width }) + 6;
        if (height > bottom - 88) throw new Error("EXPORT_FIELD_LIMIT");
        if (doc.y + height > bottom) nextPage();
        const top = doc.y;
        doc.font("Regular").fontSize(9).fillColor("#1e293b").text(text, 36, top, { width });
        doc.y = top + height;
      }
      doc.y += 10;
    }

    const { count } = doc.bufferedPageRange();
    for (let pageIndex = 0; pageIndex < count; pageIndex++) {
      doc.switchToPage(pageIndex);
      doc.font("Regular").fontSize(8).fillColor("#475569")
        .text(`Page ${pageIndex + 1} of ${count}`, 36, doc.page.height - 46, { width, align: "right", lineBreak: false });
    }
    doc.end();
  } catch (error) {
    doc.destroy(error instanceof Error ? error : new Error("PDF_EXPORT_FAILED"));
  }
  return output;
}
