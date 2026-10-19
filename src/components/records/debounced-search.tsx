"use client";

import { useEffect, useId, useState } from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

export function useDebouncedValue<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function DebouncedSearch({ label, displayLabel, value, onChange, pending = false, hint = "Search the fields displayed in this table." }: {
  label: string; displayLabel?: string; value: string; onChange: (value: string) => void; pending?: boolean; hint?: string;
}) {
  const id = useId();
  return <div className="grid min-w-0 flex-1 gap-2">
    <Label htmlFor={id}>{displayLabel ?? label}</Label>
    <div className="relative">
      <Search aria-hidden="true" className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
      <Input id={id} aria-label={label} type="search" value={value} maxLength={200} autoComplete="off"
        placeholder="Search records…" className="pr-11 pl-9"
        onChange={(event) => onChange(event.target.value)} aria-describedby={`${id}-hint`} />
      {value && <Button type="button" variant="ghost" size="icon-sm" aria-label="Clear search"
        className="absolute top-1 right-1" onClick={() => {
          onChange("");
          document.getElementById(id)?.focus();
        }}><X aria-hidden="true" /></Button>}
    </div>
    <p id={`${id}-hint`} className="type-helper">{pending ? "Updating results…" : hint}</p>
  </div>;
}
