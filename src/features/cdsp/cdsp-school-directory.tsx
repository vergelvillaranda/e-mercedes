"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CdspCapabilities } from "./capabilities";
import { createCdspSchool } from "./persistence/actions";
import type { CdspSchoolSummary } from "./persistence/participant-repository";

export function CdspSchoolDirectory({
  schools,
  capabilities,
  loadError,
}: {
  schools: readonly CdspSchoolSummary[];
  capabilities: CdspCapabilities;
  loadError: boolean;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    startTransition(async () => {
      const result = await createCdspSchool({ name });
      if (!result.ok) {
        setMessage(
          result.error === "validation"
            ? "Enter a school name using 240 characters or fewer."
            : "The school could not be added. Check your access and database connection.",
        );
        return;
      }
      setName("");
      setAdding(false);
      setMessage(`${result.data.name} was added.`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="CDSP Schools"
        description="Select a school to view its participants."
        actions={
          capabilities.create ? (
            <Button onClick={() => setAdding((value) => !value)}>
              {adding ? "Cancel" : "Add school"}
            </Button>
          ) : undefined
        }
      />
      {adding && (
        <form
          onSubmit={submit}
          className="flex max-w-xl flex-wrap items-end gap-3 rounded-lg border bg-card p-4"
        >
          <label className="grid min-w-64 flex-1 gap-2 text-sm font-medium">
            School name
            <Input
              autoFocus
              required
              maxLength={240}
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
              placeholder="Enter school name"
            />
          </label>
          <Button type="submit" disabled={pending}>
            {pending ? "Adding…" : "Save school"}
          </Button>
        </form>
      )}
      {message && <p role="status" className="text-sm text-primary">{message}</p>}
      {loadError ? (
        <p role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm">
          CDSP schools could not be loaded. No sample schools are displayed.
        </p>
      ) : schools.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {schools.map((school) => (
            <li key={school.id}>
              <Link
                href={`/cdsp/${school.id}`}
                className="block rounded-xl border bg-card p-5 transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="block font-semibold">{school.name}</span>
                <span className="mt-2 block text-sm text-muted-foreground">
                  Added {school.createdAt.toLocaleDateString("en-PH", { timeZone: "Asia/Manila" })}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border bg-card p-5 text-sm text-muted-foreground">
          No schools have been added. {capabilities.create ? "Add a school to begin." : ""}
        </p>
      )}
    </div>
  );
}
