"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { UserRound, ShieldCheck, ImagePlus } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RecordFormDialog } from "@/components/records/record-form-dialog";
import { FICTIONAL_PROFILE_NAME, PHOTO_LIMITS, PROFILE_EDIT, PROFILE_PREVIEW, inspectPhoto, type OwnProfileSummary } from "./model";

function Detail({ title, children }: { title: string; children: ReactNode }) {
  return <div className="min-w-0"><dt className="text-xs text-muted-foreground">{title}</dt><dd className="mt-1 break-words text-sm">{children}</dd></div>;
}

export function ProfileWorkspace({ account }: { account: OwnProfileSummary | null }) {
  const [name, setName] = useState(FICTIONAL_PROFILE_NAME);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState(false);
  const [photoPending, setPhotoPending] = useState(false);
  const [photoSuccess, setPhotoSuccess] = useState(false);
  const currentUrl = useRef<string | null>(null), generation = useRef(0);
  const restorePhotoFocus = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null), photoTrigger = useRef<HTMLButtonElement>(null);
  const photoDescription = useId();
  // Wait for React to re-enable the chooser before restoring focus. Focusing a
  // still-disabled button in the async handler silently fails in browsers.
  useEffect(() => { if (!photoPending && restorePhotoFocus.current) { restorePhotoFocus.current = false; photoTrigger.current?.focus(); } }, [photoPending]);
  useEffect(() => () => { generation.current++; if (currentUrl.current) URL.revokeObjectURL(currentUrl.current); }, []);
  if (!account) return <section className="rounded-lg border p-6"><h1 className="font-heading text-xl">Profile unavailable</h1><p className="mt-2 text-sm text-muted-foreground">No verified active profile is available. No profile controls have been loaded.</p></section>;
  return <div className="grid gap-6">
    <header><h1 className="font-heading text-2xl font-semibold">My Profile</h1><p className="mt-2 text-sm text-muted-foreground">Your account information and an isolated profile-editing preview.</p></header>
    <section aria-labelledby="own-account-title" className="rounded-lg border bg-card p-5 sm:p-6">
      <div className="mb-5 flex items-start gap-3"><Avatar className="size-12"><AvatarFallback><UserRound aria-hidden="true" className="size-5"/></AvatarFallback></Avatar>
        <div className="min-w-0"><h2 id="own-account-title" className="font-heading text-lg font-medium">Your signed-in account</h2><p className="mt-1 text-sm text-muted-foreground">Read-only · this information is not changed by the demonstration below.</p></div></div>
      <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <Detail title="Display name">{account.fullName}</Detail><Detail title="Canonical username">{account.username}</Detail>
        <Detail title="Assigned role">{account.roleName}</Detail><Detail title="Account status"><Badge variant="secondary">{account.accountStatus}</Badge></Detail>
        <Detail title="Assigned programs">{account.programs.length ? account.programs.join(", ") : "No explicit program assignments"}{account.allPrograms && <p className="mt-1 text-xs text-muted-foreground">SUPER_ADMIN program scope applies; actual operation grants are still required.</p>}</Detail>
        <Detail title="Email address">Managed by Supabase Auth; not loaded in this preview.</Detail>
        <Detail title="Position">Office-approved position lookup is not connected.</Detail>
      </dl>
      <p className="mt-5 border-t pt-4 text-xs text-muted-foreground">Username, role, position, program assignments and account status are not self-editable here. Phone and photo persistence are not fields in the current profile schema.</p>
    </section>
    <section aria-labelledby="demo-profile-title" className="rounded-lg border bg-card p-5 sm:p-6">
      <Badge variant="outline">Fictional demonstration only</Badge>
      <h2 id="demo-profile-title" className="mt-3 font-heading text-lg font-medium">Profile editing preview</h2>
      <p className="mt-2 text-sm text-muted-foreground">Use fictional names and test images only. Changes stay in this mounted page, disappear on reload and never update your account or cloud storage. Name validation is provisional.</p>
      <div className="my-5 flex min-w-0 items-center gap-4">
        <Avatar className="size-16">{photo && <AvatarImage src={photo} alt="Temporary fictional profile photo preview"/>}<AvatarFallback className="text-lg">FP</AvatarFallback></Avatar>
        <div className="min-w-0"><p className="break-words font-medium" aria-live="polite">{name}</p><p className="text-xs text-muted-foreground">Not your account identity</p></div>
      </div>
      <div className="flex flex-wrap gap-2">
        <RecordFormDialog allowed mode="edit" title="Edit fictional profile" triggerLabel="Edit demo profile" description="Only the fictional display name is editable. This validates a preview; it does not save your account."
          schema={PROFILE_EDIT} fields={[{ name: "fullName", label: "Display name", required: true, maxLength: 200, description: "Existing nonempty-name rule; 200-character provisional UI limit." }]}
          defaultValues={{ fullName: name }} confirmDiscard feedback={{ scope: "demonstration", subject: "profile" }} successMessage="Fictional preview updated for this page only. Your account was not changed."
          onSave={async values => {
            const response = await fetch("/profile/preview", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values), signal: AbortSignal.timeout(10000) });
            if (!response.ok) return { ok: false, reason: [401,403].includes(response.status) ? "forbidden" : "unavailable" };
            const parsed = PROFILE_PREVIEW.safeParse(await response.json()); if (!parsed.success || !PROFILE_EDIT.safeParse({ fullName: parsed.data.fullName }).success) return { ok: false };
            setName(parsed.data.fullName); return { ok: true };
          }}/>
        <Button ref={photoTrigger} type="button" variant="outline" disabled={photoPending} aria-describedby={photoDescription} onClick={() => fileInput.current?.click()}><ImagePlus aria-hidden="true"/>{photoPending ? "Checking photo…" : "Choose preview photo"}</Button>
        {photo && <Button type="button" variant="outline" onClick={() => { generation.current++; if (currentUrl.current) URL.revokeObjectURL(currentUrl.current); currentUrl.current = null; setPhoto(null); setPhotoSuccess(false); photoTrigger.current?.focus(); }}>Clear photo preview</Button>}
      </div>
      <input ref={fileInput} type="file" accept="image/png,image/jpeg" className="sr-only" tabIndex={-1} aria-label="Fictional photo file" onChange={async event => {
        const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (!file) return;
        const version = ++generation.current; setPhotoPending(true); setPhotoError(false); setPhotoSuccess(false);
        let url: string | null = null;
        try {
          if (file.size > PHOTO_LIMITS.bytes) throw new Error("PHOTO_PREVIEW_INVALID");
          const dimensions = inspectPhoto(new Uint8Array(await file.arrayBuffer()), file.type);
          const decoded = await createImageBitmap(file);
          try { if (decoded.width !== dimensions.width || decoded.height !== dimensions.height) throw new Error("PHOTO_PREVIEW_INVALID"); } finally { decoded.close(); }
          if (generation.current !== version) return;
          url = URL.createObjectURL(file); if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
          currentUrl.current = url; setPhoto(url); url = null; setPhotoSuccess(true);
        } catch { if (generation.current === version) setPhotoError(true); }
        finally { if (url) URL.revokeObjectURL(url); if (generation.current === version) { restorePhotoFocus.current = true; setPhotoPending(false); } }
      }}/>
      <p id={photoDescription} className="mt-3 text-xs text-muted-foreground">PNG or JPEG · up to 2 MiB · 64–2048 pixels per side. Provisional preview limits. No filename, image or metadata is uploaded; private storage and image lifecycle require approval.</p>
      {photoError && <p role="alert" className="mt-3 text-sm text-destructive">The photo could not be previewed. Choose a valid PNG or JPEG within the stated limits.</p>}
      {photoSuccess && <p role="status" className="mt-3 text-sm text-primary">Temporary photo preview ready. Nothing was uploaded.</p>}
    </section>
    <section id="account-security" aria-labelledby="account-security-title" className="rounded-lg border bg-card p-5 sm:p-6">
      <div className="flex items-center gap-2"><ShieldCheck aria-hidden="true" className="size-5 text-primary"/><h2 id="account-security-title" className="font-heading text-lg font-medium">Account security</h2></div>
      <p className="mt-3 text-sm text-muted-foreground">Passwords and email are managed exclusively by Supabase Auth. Password change is unavailable until the recent-identity verification, reauthentication, confirmation and recovery policy is approved. No password is collected or stored by this page.</p>
      <Button type="button" variant="outline" disabled className="mt-4">Change password — unavailable</Button>
    </section>
  </div>;
}
