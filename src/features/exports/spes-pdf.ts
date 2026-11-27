import PDFDocument from "pdfkit";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ExportCell } from "./encode";

/** Server-only, in-memory export. Fonts are embedded; no remote assets or record files. */
export async function spesDirectoryPdf(rows: ExportCell[][], directory: "Applicants" | "Beneficiaries", date: string) {
  const fonts = path.join(process.cwd(), "src/features/exports/fonts");
  const doc = new PDFDocument({ size: "A4", margin: 36, bufferPages: true,
    font: path.join(fonts, "LiberationSans-Regular.ttf"),
    info: { Title: `SPES ${directory}`, Author: "E-Peso Mercedes" } });
  doc.registerFont("Regular", readFileSync(path.join(fonts, "LiberationSans-Regular.ttf")));
  doc.registerFont("Bold", readFileSync(path.join(fonts, "LiberationSans-Bold.ttf")));
  const chunks: Buffer[] = [];
  let size = 0;
  const output = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > 20 * 1024 * 1024) doc.destroy(new Error("EXPORT_LIMIT"));
      else chunks.push(chunk);
    });
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  try {
    const width = doc.page.width - 72, column = (width - 20) / 2, bottom = doc.page.height - 50;
    const heading = () => {
      doc.font("Bold").fontSize(16).fillColor("#234a70").text(`SPES ${directory}`, 36, 30);
      doc.font("Regular").fontSize(9).fillColor("#475569")
        .text(`${date} | ${rows.length - 1} authorized filtered records | Confidential`, 36, 54);
      doc.moveTo(36, 73).lineTo(36 + width, 73).strokeColor("#b9d9eb").stroke();
      doc.y = 88;
    };
    const page = () => { doc.addPage(); heading(); };
    heading();
    if (rows.length === 1) doc.font("Regular").fontSize(11).text("No records match the selected filters.");
    for (let index = 1; index < rows.length; index++) {
      if (doc.y + 100 > bottom) page();
      doc.font("Bold").fontSize(11).fillColor("#234a70").text(`${index}. ${rows[index][1] ?? "Not recorded"}`, 36, doc.y, { width });
      doc.y += 8;
      for (let field = 0; field < rows[0].length; field += 2) {
        const values = [field, field + 1].filter(i => i < rows[0].length).map(i =>
          `${rows[0][i]}: ${rows[index][i] ?? "Not recorded"}`);
        doc.font("Regular").fontSize(9);
        const height = Math.max(...values.map(value => doc.heightOfString(value, { width: column }))) + 9;
        if (height > bottom - 88) throw new Error("EXPORT_FIELD_LIMIT");
        if (doc.y + height > bottom) page();
        const top = doc.y;
        values.forEach((value, side) => doc.font("Regular").fontSize(9).fillColor("#1e293b")
          .text(value, 36 + side * (column + 20), top, { width: column }));
        doc.y = top + height;
      }
      doc.y += 12;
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
