import type { Metadata } from "next";
import { navigationItems } from "@/config/navigation";
import { appConfig } from "@/config/app";
import { PageHeader } from "./page-header";

export function getModuleMetadata(href: string): Metadata {
  const item = navigationItems.find((candidate) => candidate.href === href);
  if (!item)
    throw new Error("Placeholder route must be registered in navigation.");
  return { title: `${item.label} | ${appConfig.name}` };
}

export function ModulePlaceholder({ href }: { href: string }) {
  const item = navigationItems.find((candidate) => candidate.href === href);
  if (!item)
    throw new Error("Placeholder route must be registered in navigation.");
  return (
    <>
      <PageHeader title={item.label} description={item.description} />
      <section
        aria-label="Module implementation status"
        className="max-w-2xl border-t pt-4"
      >
        <h2 className="text-sm font-medium">Module not implemented</h2>
        <p className="type-helper mt-1">
          This page establishes navigation and layout only. Module functionality
          will be added in a later phase.
        </p>
        <p className="type-helper mt-3">
          Authentication is not connected. No records or account operations are
          available.
        </p>
      </section>
    </>
  );
}
