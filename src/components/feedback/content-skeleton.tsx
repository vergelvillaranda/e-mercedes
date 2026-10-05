import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TableSurface } from "@/components/tables/table-surface";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function CardSkeleton() {
  return (
    <div role="status" aria-label="Loading card" aria-busy="true">
      <Card aria-hidden="true">
        <CardHeader>
          <Skeleton className="h-4 w-2/5" />
        </CardHeader>
        <CardContent className="grid gap-3">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-3 w-3/5" />
        </CardContent>
      </Card>
    </div>
  );
}

export function TableSkeleton({
  rows = 3,
  columns = 4,
}: {
  rows?: number;
  columns?: number;
}) {
  return (
    <div role="status" aria-label="Loading table" aria-busy="true">
      <TableSurface label="Table loading placeholders">
        <Table aria-hidden="true">
          <TableHeader>
            <TableRow>
              {Array.from({ length: columns }, (_, index) => (
                <TableHead key={index}>
                  <Skeleton className="h-3 w-20" />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {Array.from({ length: rows }, (_, row) => (
              <TableRow key={row}>
                {Array.from({ length: columns }, (_, column) => (
                  <TableCell key={column}>
                    <Skeleton className="h-3 w-4/5" />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableSurface>
    </div>
  );
}

export function PageContentSkeleton() {
  return (
    <div
      className="grid min-w-0 grid-cols-1 gap-6"
      role="status"
      aria-label="Loading page content"
      aria-busy="true"
    >
      <div aria-hidden="true" className="grid gap-2">
        <Skeleton className="h-7 w-52" />
        <Skeleton className="h-3 w-64 max-w-full" />
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        <CardSkeleton />
        <CardSkeleton />
      </div>
      <TableSkeleton />
    </div>
  );
}
