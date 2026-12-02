import assert from "node:assert/strict";
import { test } from "node:test";
import { directoryPdf } from "../../src/features/exports/directory-pdf";

test("directory PDF is generated as a bounded document for filtered records", async () => {
  const pdf = await directoryPdf(
    [["Name", "Status"], ["Fictional Applicant", "Pending Review"]],
    "TUPAD Applicants",
    "2026-12-02",
    0,
  );
  assert.match(pdf.subarray(0, 8).toString("ascii"), /^%PDF-/);
  assert.match(pdf.subarray(-16).toString("ascii"), /%%EOF/);
  assert.ok(pdf.byteLength < 20 * 1024 * 1024);
});

test("directory PDF handles an empty filtered result", async () => {
  const pdf = await directoryPdf([["Name", "Status"]], "Job Fairs Applicants", "2026-12-02");
  assert.match(pdf.subarray(0, 8).toString("ascii"), /^%PDF-/);
});
