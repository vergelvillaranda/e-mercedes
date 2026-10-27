"use client";

import { Fragment } from "react";
import { NavigationLink as Link } from "./navigation-link";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { type BreadcrumbEntry } from "@/config/navigation";

export function AppBreadcrumbs({
  items,
}: {
  items: readonly BreadcrumbEntry[];
}) {
  return (
    <Breadcrumb aria-label="Page location" className="min-w-0">
      <BreadcrumbList className="flex-nowrap gap-2 text-helper">
        {items.map((item, index) => {
          const last = index === items.length - 1;
          return (
            <Fragment key={`${item.label}-${index}`}>
              {index > 0 && <BreadcrumbSeparator className="hidden sm:block" />}
              <BreadcrumbItem
                className={last ? "min-w-0" : "hidden shrink-0 sm:inline-flex"}
              >
                {last ? (
                  <BreadcrumbPage className="truncate font-medium">
                    {item.label}
                  </BreadcrumbPage>
                ) : item.href ? (
                  <BreadcrumbLink
                    render={<Link href={item.href} />}
                    className="rounded-sm"
                  >
                    {item.label}
                  </BreadcrumbLink>
                ) : (
                  <span>{item.label}</span>
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
