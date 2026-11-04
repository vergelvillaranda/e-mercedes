import { TupadLifecycleFixture } from "./tupad-lifecycle";
import { TupadDirectoryFixture } from "./tupad-directory";
import { useState } from "react";
import { z } from "zod";
import { RecordsTable, type RecordColumn } from "../../../src/components/records/data-table";
import { RecordFormDialog } from "../../../src/components/records/record-form-dialog";
import { ConfirmationDialog } from "../../../src/components/records/confirmation-dialog";
import { PermissionAction } from "../../../src/components/records/permission-action";
import { TupadRecordDetail } from "../../../src/features/tupad/tupad-record-detail";
import type { TupadDemoRecord } from "../../../src/features/tupad/demo-records";

const schema = z.object({ label: z.string().trim().min(3, "Enter at least 3 characters.").max(40, "Use 40 characters or fewer.") });
const columns: readonly RecordColumn<{ id: string; label: string }>[] = [{ id: "label", label: "Label", value: (row) => row.label }];
const data = [{ id: "fixture", label: "Synthetic component fixture" }];
const getId = (row: typeof data[number]) => row.id;
const searchValues = (row: typeof data[number]) => [row.label];

// Test-only UI. No real mutation handler or application route imports this file.
export function RecordComponentsFixture(props:{records:readonly TupadDemoRecord[]}) {
  if(new URLSearchParams(location.search).has("lifecycle"))return <TupadLifecycleFixture/>;
  return new URLSearchParams(location.search).has("live-directory")?<TupadDirectoryFixture/>:<RecordComponentsContent {...props}/>;
}
function RecordComponentsContent({ records }: { records: readonly TupadDemoRecord[] }) {
  const params = new URLSearchParams(window.location.search);
  const [state, setState] = useState<"ready" | "loading" | "error">(params.has("loading") ? "loading" : params.has("error") ? "error" : "ready");
  const [saved, setSaved] = useState(0);
  const [confirmed, setConfirmed] = useState(0);
  const allowed = !params.has("denied");
  const mode = params.has("edit") ? "edit" : "create";
  return <main className="page-container grid gap-6">
    <h1 className="type-page-title">Synthetic records component fixture</h1>
    {params.has("detailId") && <TupadRecordDetail recordId={params.get("detailId")} records={records} />}
    <RecordsTable label="Fixture records" records={params.has("empty") ? [] : data} columns={columns}
      getRowId={getId} searchValues={searchValues} state={state} onRetry={() => setState("ready")} />
    <PermissionAction allowed={allowed}>Restricted action</PermissionAction>
    <RecordFormDialog allowed={allowed} mode={mode} triggerLabel={mode === "edit" ? "Edit fixture" : "Create fixture"}
      title={mode === "edit" ? "Edit synthetic fixture" : "Create synthetic fixture"}
      description="Synthetic component test only. No database writes."
      schema={schema} fields={[{ name: "label", label: "Reference label", required: true, maxLength: 40 }]}
      defaultValues={{ label: mode === "edit" ? "Existing synthetic label" : "" }}
      onSave={async () => {
        await new Promise((resolve) => setTimeout(resolve, 300));
        if (params.has("saveFails")) throw new Error("SYNTHETIC_PRIVATE_DIAGNOSTIC");
        setSaved((count) => count + 1); return { ok: true };
      }} />
    <ConfirmationDialog allowed={allowed} destructive triggerLabel="Archive fixture" title="Archive synthetic fixture?"
      description="This acts only on an in-memory counter. It does not delete a record." confirmLabel="Confirm archive"
      onConfirm={async () => {
        await new Promise((resolve) => setTimeout(resolve, 300));
        if (params.has("confirmFails")) throw new Error("SYNTHETIC_PRIVATE_DIAGNOSTIC");
        setConfirmed((count) => count + 1);
      }} />
    <p>Saved fixtures: {saved}. Confirmed actions: {confirmed}.</p>
    <a href="/programs/tupad" className="text-primary underline">Back to TUPAD preview</a>
  </main>;
}
