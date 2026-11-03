"use client";

import { memo, useId, useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, SlidersHorizontal, RotateCcw } from "lucide-react";
import {
  useTable, tableFeatures, rowSortingFeature, rowPaginationFeature,
  createSortedRowModel, createPaginatedRowModel, sortFn_text,
  type ColumnDef, type SortingState,
} from "@tanstack/react-table";
import { TableSurface } from "@/components/tables/table-surface";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RecordsLoading } from "./records-loading";
import { FeedbackState } from "@/components/feedback/feedback-state";
import { filterRecords } from "@/lib/records/search";
import { DebouncedSearch, useDebouncedValue } from "./debounced-search";

// Installed TanStack v9 APIs, not the deprecated v8 compatibility adapter.
const recordsTableFeatures = tableFeatures({
  rowSortingFeature, rowPaginationFeature,
  sortedRowModel: createSortedRowModel(), paginatedRowModel: createPaginatedRowModel(),
  sortFns: { text: sortFn_text },
});

export type RecordColumn<T> = {
  id: string; label: string; value: (record: T) => string;
  render?: (record: T) => ReactNode; sortable?: boolean;
};
export type RecordFilter<T> = {
  label: string; options: readonly { value: string; label: string }[];
  allLabel?: string;
  value: (record: T) => string;
};
type RecordsTableProps<T extends object> = {
  label: string; records: readonly T[]; columns: readonly RecordColumn<T>[];
  getRowId: (record: T) => string; searchValues: (record: T) => readonly string[];
  filter?: RecordFilter<T>; filters?: readonly RecordFilter<T>[]; state?: "ready" | "loading" | "error";
  onRetry?: () => void; emptyTitle?: string; emptyDescription?: string;
  presentation?: "directory";
};

/** Client-only interaction over an already-authorized, minimized collection.
 * Never fetches or authorizes data. Large/live datasets need a separately secured
 * server query/pagination adapter, not a full-table download into this component.
 */
export function RecordsTable<T extends object>({ label, records, columns, getRowId, searchValues, filter, filters,
  state = "ready", onRetry, emptyTitle = "No records yet",
  emptyDescription = "Records will appear here when available.", presentation,
}: RecordsTableProps<T>) {
  const [search, setSearch] = useState("");
  const [filterValues, setFilterValues] = useState<Record<string,string>>({});
  const activeFilters=useMemo(()=>filters??(filter?[filter]:[]),[filters,filter]);
  const [sorting, setSorting] = useState<SortingState>([]);
  const query = useDebouncedValue(search);
  const id = useId();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const directory = presentation === "directory";
  const hasFilters = Boolean(search || Object.values(filterValues).some(Boolean));
  const filtered = useMemo(() => filterRecords(records, query, searchValues,
    (record) => activeFilters.every(item=>!filterValues[item.label]||item.value(record)===filterValues[item.label])),
  [records, query, searchValues, activeFilters, filterValues]);

  if (state === "loading") return <RecordsLoading label={`Loading ${label}`} />;
  if (state === "error") return <div role="alert" className="rounded-lg border bg-card">
    <FeedbackState variant="error" title="Records could not be loaded"
      description="Please try again. If the problem continues, contact your administrator."
      action={onRetry && <Button type="button" variant="outline" onClick={onRetry}>Try again</Button>} />
  </div>;

  return <section aria-label={label} className={`grid min-w-0 grid-cols-1 gap-4 ${directory ? "tupad-directory glass-surface rounded-2xl border p-3 sm:p-5" : ""}`}>
    <div className={directory ? "records-toolbar records-toolbar--directory" : "records-toolbar flex min-w-0 flex-col items-stretch gap-4 rounded-xl border bg-card p-4 sm:flex-row sm:flex-wrap sm:items-start"}>
      <div className={directory ? "records-directory-search" : "contents"}>
      <DebouncedSearch label={`Search ${label}`} displayLabel={directory ? "Search records" : undefined} hint={directory ? "Name, TUPAD ID, barangay or municipality." : undefined} value={search} onChange={setSearch} pending={search !== query} />
      {directory && <Button type="button" variant="outline" className="records-directory-filter-toggle sm:hidden" aria-expanded={filtersOpen} aria-controls={`${id}-filters`} onClick={()=>setFiltersOpen(value=>!value)}><SlidersHorizontal aria-hidden="true" className="size-4"/>Filters{Object.values(filterValues).some(Boolean) ? " · Active" : ""}</Button>}
      </div>
      <div id={`${id}-filters`} className={directory ? `records-directory-filters ${filtersOpen ? "grid" : "hidden"} sm:grid` : "contents"}>
      {activeFilters.map((item,index)=><div key={item.label} className={directory ? "records-directory-filter" : "grid min-w-0 gap-2 sm:w-48"}>
        <Label htmlFor={`${id}-filter-${index}`}>{item.label}</Label>
        <div className={directory ? "records-directory-select" : "contents"}>
        <select id={`${id}-filter-${index}`} value={filterValues[item.label]??""} onChange={(event) => setFilterValues(previous=>({...previous,[item.label]:event.target.value}))}
          title={directory ? item.options.find(option=>option.value===filterValues[item.label])?.label ?? item.allLabel ?? `All ${item.label.toLowerCase()}` : undefined}
          className={directory ? "records-directory-select-input" : "h-9 min-h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm sm:min-h-9"}>
          <option value="">{item.allLabel ?? `All ${item.label.toLowerCase()}`}</option>
          {item.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        {directory && <ChevronDown aria-hidden="true" className="records-directory-select-icon"/>}
        </div>
      </div>)}
      </div>
    </div>
    {directory && <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm"><p className="text-muted-foreground"><strong className="font-semibold text-foreground tabular-nums">{filtered.length}</strong> {filtered.length === 1 ? "result" : "results"} · connected records</p><Button type="button" variant="ghost" disabled={!hasFilters} onClick={()=>{setSearch("");setFilterValues({});}}><RotateCcw aria-hidden="true" className="size-3.5"/>Clear Filters</Button></div>}
    {directory && <p className="text-xs leading-relaxed text-muted-foreground sm:hidden">Scroll the table horizontally to view all fields and record actions.</p>}
    {/* Search/filter changes reset pagination without replacing the focused toolbar. */}
    <RecordsTableView key={JSON.stringify([query, activeFilters.map(item=>filterValues[item.label]??"")])} label={label} records={filtered}
      columns={columns} getRowId={getRowId} sorting={sorting} onSortingChange={setSorting}
      searching={Boolean(query || Object.values(filterValues).some(Boolean))} emptyTitle={emptyTitle} emptyDescription={emptyDescription} presentation={presentation} />
  </section>;
}

// Typing updates the toolbar immediately; the existing rows only render again
// when the debounced results, sort order or pagination actually change.
const RecordsTableView = memo(RecordsTableViewComponent) as typeof RecordsTableViewComponent;

function RecordsTableViewComponent<T extends object>({ label, records, columns, getRowId, sorting, onSortingChange,
  searching, emptyTitle, emptyDescription, presentation,
}: Pick<RecordsTableProps<T>, "label" | "records" | "columns" | "getRowId"> & {
  sorting: SortingState; onSortingChange: (sorting: SortingState) => void;
  searching: boolean; emptyTitle: string; emptyDescription: string;
  presentation?: "directory";
}) {
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
  const pageIndex = Math.min(pagination.pageIndex, Math.max(0, Math.ceil(records.length / pagination.pageSize) - 1));
  const id = useId();
  const definitions = useMemo<ColumnDef<typeof recordsTableFeatures, T>[]>(() => columns.map((column) => ({
    id: column.id, header: column.label, accessorFn: column.value, enableSorting: column.sortable !== false, sortFn: "text",
  })), [columns]);
  const table = useTable({ features: recordsTableFeatures, data: records, columns: definitions, getRowId,
    state: { pagination: { ...pagination, pageIndex }, sorting },
    onPaginationChange: setPagination, autoResetPageIndex: false,
    onSortingChange: (updater) => {
      onSortingChange(typeof updater === "function" ? updater(sorting) : updater);
      setPagination((previous) => ({ ...previous, pageIndex: 0 }));
    },
  });
  const pageCount = Math.max(1, table.getPageCount());
  const surface = <TableSurface label={`${label} table; scroll horizontally for more columns`} className={presentation === "directory" ? "tupad-directory-table" : undefined} footer={<>
    <p role="status" aria-live="polite" aria-atomic="true" className="type-helper">
      {records.length ? `${pageIndex * pagination.pageSize + 1}–${Math.min((pageIndex + 1) * pagination.pageSize, records.length)} of ${records.length} records` : "0 records"}
    </p>
    <div className="flex flex-wrap items-center gap-3">
      <Label htmlFor={`${id}-size`}>Rows per page</Label>
      <select id={`${id}-size`} value={pagination.pageSize} onChange={(event) => setPagination({ pageIndex: 0, pageSize: Number(event.target.value) })}
        className="min-h-11 rounded-md border border-input bg-background px-2 text-sm sm:min-h-9">
        {[10, 20, 50].map((size) => <option key={size} value={size}>{size}</option>)}
      </select>
      <nav aria-label={`${label} pagination`} className="flex items-center gap-2">
        <Button type="button" variant="outline" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>Previous</Button>
        <span className="text-sm tabular-nums">Page {pageIndex + 1} of {pageCount}</span>
        <Button type="button" variant="outline" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>Next</Button>
      </nav>
    </div>
  </>}>
    <Table>
      <TableCaption className="sr-only">{label}. Sort using column buttons; navigate records using pagination below.</TableCaption>
      <TableHeader>{table.getHeaderGroups().map((group) => <TableRow key={group.id}>
        {group.headers.map((header) => {
          const direction = header.column.getIsSorted();
          const Icon = direction === "asc" ? ArrowUp : direction === "desc" ? ArrowDown : ArrowUpDown;
          return <TableHead key={header.id} scope="col" aria-sort={direction === "asc" ? "ascending" : direction === "desc" ? "descending" : "none"}>
            {header.column.getCanSort() ? <Button type="button" variant="ghost" className="-ml-2"
              aria-label={`Sort by ${String(header.column.columnDef.header)}`}
              onClick={header.column.getToggleSortingHandler()}>
              {String(header.column.columnDef.header)}<Icon aria-hidden="true" className="size-3.5" />
            </Button> : String(header.column.columnDef.header)}
          </TableHead>;
        })}
      </TableRow>)}</TableHeader>
      <TableBody>{table.getRowModel().rows.map((row) => <TableRow key={row.id}>
        {columns.map((column) => <TableCell key={column.id} className="max-w-72 whitespace-normal break-words">
          {column.render ? column.render(row.original) : column.value(row.original)}
        </TableCell>)}
      </TableRow>)}</TableBody>
    </Table>
    {!records.length && <FeedbackState title={searching ? "No matching records" : emptyTitle}
      description={searching ? "Try a different search or clear the filters." : emptyDescription} />}
  </TableSurface>;
  // Do not translate an interactive table: moving anchors can destabilize
  // action menus and keyboard interactions during scroll-into-view.
  return presentation === "directory" ? <div className="tupad-results min-w-0">{surface}</div> : surface;
}
