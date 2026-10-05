"use client";

import { useState } from "react";
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Download,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { FormField } from "@/components/forms/form-field";
import { FeedbackState } from "@/components/feedback/feedback-state";
import { ActionButton } from "@/components/shared/action-button";
import {
  StatusBadge,
  type StatusVariant,
} from "@/components/shared/status-badge";
import { TableSurface } from "@/components/tables/table-surface";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
} from "@/components/ui/pagination";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";

function demoConfirmation() {
  toast.success("Demo action completed.", {
    description: "No records were created or changed.",
  });
}

export function ButtonExamples() {
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={demoConfirmation}>
          <Plus aria-hidden="true" />
          Primary action
        </Button>
        <Button variant="secondary" onClick={demoConfirmation}>
          Secondary action
        </Button>
        <Button variant="outline" onClick={demoConfirmation}>
          <Download aria-hidden="true" />
          Export example
        </Button>
        <Button variant="ghost" onClick={demoConfirmation}>
          Ghost action
        </Button>
        <Button variant="destructive" onClick={demoConfirmation}>
          <Trash2 aria-hidden="true" />
          Destructive example
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={demoConfirmation}>
          <Archive aria-hidden="true" />
          Archive example
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="Search example"
          onClick={demoConfirmation}
        >
          <Search aria-hidden="true" />
        </Button>
        <ActionButton isLoading loadingLabel="Saving…">
          Save example
        </ActionButton>
        <Button disabled>Disabled action</Button>
        <Button variant="link" onClick={demoConfirmation}>
          Text action
        </Button>
      </div>
      <p className="type-helper">
        Icon-only actions require an accessible name. Loading actions remain
        disabled until complete.
      </p>
    </div>
  );
}

const exampleOptions = [
  { value: "standard", label: "Standard density" },
  { value: "compact", label: "Compact density" },
  { value: "comfortable", label: "Comfortable density" },
];

export function FormExamples() {
  const [date, setDate] = useState<Date>();
  const [dateOpen, setDateOpen] = useState(false);

  return (
    <div className="grid gap-5">
      <fieldset className="min-w-0">
        <legend className="type-card-title mb-3">Basic fields</legend>
        <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormField id="demo-title" label="Example title" required>
            {(props) => (
              <Input {...props} placeholder="Enter a demonstration title" />
            )}
          </FormField>
          <FormField id="demo-density" label="Display density">
            {({ id, required, ...ariaProps }) => (
              <Select
                id={id}
                name="demo-density"
                items={exampleOptions}
                defaultValue="standard"
                required={required}
              >
                <SelectTrigger {...ariaProps} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {exampleOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
          <FormField
            id="demo-disabled"
            label="Unavailable field"
            description="Disabled until the relevant action is available."
          >
            {(props) => (
              <Input {...props} disabled defaultValue="Disabled example" />
            )}
          </FormField>
        </div>
      </fieldset>
      <fieldset className="min-w-0">
        <legend className="type-card-title mb-3">Validation & dates</legend>
        <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormField
            id="demo-error"
            label="Validation example"
            required
            error="Enter at least three characters."
          >
            {(props) => <Input {...props} defaultValue="A" />}
          </FormField>
          <FormField id="demo-date" label="Date input">
            {(props) => <Input {...props} type="date" />}
          </FormField>
          <div className="grid content-start gap-2">
            <Label htmlFor="demo-calendar" className="leading-5">
              Calendar control
            </Label>
            <Popover open={dateOpen} onOpenChange={setDateOpen}>
              <PopoverTrigger
                render={
                  <Button
                    id="demo-calendar"
                    variant="outline"
                    aria-describedby="demo-calendar-help"
                    className="w-full justify-start font-normal"
                  />
                }
              >
                {date
                  ? date.toLocaleDateString("en-PH", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })
                  : "Choose example date"}
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0">
                <Calendar
                  mode="single"
                  selected={date}
                  onSelect={(value) => {
                    setDate(value);
                    setDateOpen(false);
                  }}
                  defaultMonth={new Date(2026, 9, 1)}
                  today={new Date(2026, 9, 5)}
                />
              </PopoverContent>
            </Popover>
            <p id="demo-calendar-help" className="type-helper">
              Calendar specimen fixed to October 2026.
            </p>
          </div>
        </div>
      </fieldset>
      <FormField id="demo-notes" label="Example notes">
        {(props) => (
          <Textarea {...props} placeholder="Add demonstration notes" rows={3} />
        )}
      </FormField>
    </div>
  );
}

// Specimens are UI references, not invented citizen or program records.
const specimens: {
  id: string;
  name: string;
  kind: string;
  status: string;
  variant: StatusVariant;
}[] = [
  {
    id: "DEMO-001",
    name: "Typography specimen",
    kind: "Type scale",
    status: "Ready",
    variant: "success",
  },
  {
    id: "DEMO-002",
    name: "Button specimen",
    kind: "Action control",
    status: "Review",
    variant: "warning",
  },
  {
    id: "DEMO-003",
    name: "Form specimen",
    kind: "Input control",
    status: "Reference",
    variant: "info",
  },
  {
    id: "DEMO-004",
    name: "Surface specimen",
    kind: "Container",
    status: "Archived",
    variant: "neutral",
  },
  {
    id: "DEMO-005",
    name: "Feedback specimen",
    kind: "Message pattern",
    status: "Attention",
    variant: "danger",
  },
];

export function TableExample() {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>(["DEMO-002"]);
  const [query, setQuery] = useState("");
  const [family, setFamily] = useState("all");
  const pageSize = 3;
  // Local reference interactions only; no business or global search endpoint.
  const filteredSpecimens = specimens.filter(
    (specimen) =>
      (family === "all" || specimen.variant === family) &&
      `${specimen.id} ${specimen.name} ${specimen.kind}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const totalPages = Math.max(
    1,
    Math.ceil(filteredSpecimens.length / pageSize),
  );
  const visibleSpecimens = filteredSpecimens.slice(
    (page - 1) * pageSize,
    page * pageSize,
  );

  return (
    <div className="grid min-w-0 gap-3">
      <div
        role="group"
        aria-label="Demo specimen filters"
        className="flex flex-wrap items-end gap-3"
      >
        <div className="grid w-full gap-2 sm:w-64">
          <Label htmlFor="demo-search">Search specimens</Label>
          <Input
            id="demo-search"
            type="search"
            placeholder="Name or reference"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="grid w-full gap-2 sm:w-44">
          <Label htmlFor="demo-family">Status family</Label>
          <Select
            id="demo-family"
            items={statusOptions}
            value={family}
            onValueChange={(value) => {
              setFamily(value ?? "all");
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {statusOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          variant="ghost"
          disabled={!query && family === "all"}
          onClick={() => {
            setQuery("");
            setFamily("all");
            setPage(1);
          }}
        >
          Clear filters
        </Button>
      </div>
      <TableSurface
        label="Scrollable demonstration specimens"
        footer={
          <>
            <p className="type-helper" aria-live="polite">
              {selected.length} selected · Page {page} of {totalPages} ·{" "}
              {filteredSpecimens.length} demo specimens · Selection retained
              across filters
            </p>
            <Pagination className="mx-0 w-auto" aria-label="Demo table pages">
              <PaginationContent>
                <PaginationItem>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Previous demo page"
                    disabled={page === 1}
                    onClick={() => setPage(page - 1)}
                  >
                    <ChevronLeft aria-hidden="true" />
                  </Button>
                </PaginationItem>
                {Array.from({ length: totalPages }, (_, index) => (
                  <PaginationItem key={index}>
                    <Button
                      variant={page === index + 1 ? "secondary" : "ghost"}
                      size="icon"
                      aria-label={`Demo page ${index + 1}`}
                      aria-current={page === index + 1 ? "page" : undefined}
                      onClick={() => setPage(index + 1)}
                    >
                      {index + 1}
                    </Button>
                  </PaginationItem>
                ))}
                <PaginationItem>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Next demo page"
                    disabled={page === totalPages}
                    onClick={() => setPage(page + 1)}
                  >
                    <ChevronRight aria-hidden="true" />
                  </Button>
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          </>
        }
      >
        <Table>
          <TableCaption className="sr-only">
            DEMO data — component specimens only.
          </TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col" className="w-12">
                <span className="sr-only">Selection</span>
              </TableHead>
              <TableHead scope="col">Reference</TableHead>
              <TableHead scope="col">Specimen</TableHead>
              <TableHead scope="col">Category</TableHead>
              <TableHead scope="col">Status</TableHead>
              <TableHead scope="col" className="w-14 text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleSpecimens.length === 0 && (
              <TableRow>
                <TableCell colSpan={6}>
                  <FeedbackState
                    title="No matching specimens"
                    description="Try another search term or clear your filters."
                    action={
                      <Button
                        variant="outline"
                        onClick={() => {
                          setQuery("");
                          setFamily("all");
                          setPage(1);
                        }}
                      >
                        Clear specimen filters
                      </Button>
                    }
                  />
                </TableCell>
              </TableRow>
            )}
            {visibleSpecimens.map((specimen) => (
              <TableRow
                key={specimen.id}
                data-state={
                  selected.includes(specimen.id) ? "selected" : undefined
                }
              >
                <TableCell>
                  <input
                    type="checkbox"
                    className="size-4 cursor-pointer accent-primary"
                    aria-label={`Select ${specimen.name}`}
                    checked={selected.includes(specimen.id)}
                    onChange={(event) =>
                      setSelected((current) =>
                        event.target.checked
                          ? [...current, specimen.id]
                          : current.filter((id) => id !== specimen.id),
                      )
                    }
                  />
                </TableCell>
                <TableCell className="font-mono text-helper text-muted-foreground">
                  {specimen.id}
                </TableCell>
                <TableCell className="font-medium">{specimen.name}</TableCell>
                <TableCell className="text-muted-foreground">
                  {specimen.kind}
                </TableCell>
                <TableCell>
                  <StatusBadge
                    status={specimen.status}
                    variant={specimen.variant}
                  />
                </TableCell>
                <TableCell className="text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Actions for ${specimen.name}`}
                        />
                      }
                    >
                      <MoreHorizontal aria-hidden="true" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={demoConfirmation}>
                        Inspect demo specimen
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={demoConfirmation}>
                        <Archive aria-hidden="true" />
                        Archive example
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableSurface>
    </div>
  );
}

export function DialogExamples() {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" />}>
        Open example dialog
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader className="pr-8">
          <DialogTitle>Review a demonstration</DialogTitle>
          <DialogDescription>
            This is a dialog specimen. Confirming only displays a message; no
            business data is changed.
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          <dt className="text-muted-foreground">Specimen</dt>
          <dd className="font-medium">Dialog confirmation</dd>
          <dt className="text-muted-foreground">Effect</dt>
          <dd>Displays a demonstration toast only.</dd>
        </dl>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            Cancel
          </DialogClose>
          <DialogClose render={<Button onClick={demoConfirmation} />}>
            Confirm example
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const statusOptions = [
  { value: "all", label: "All families" },
  { value: "neutral", label: "Neutral" },
  { value: "info", label: "Information" },
  { value: "success", label: "Success" },
  { value: "warning", label: "Warning" },
  { value: "danger", label: "Danger" },
];

export function RetryExample() {
  return (
    <Button
      variant="outline"
      onClick={() =>
        toast("Retry demonstration", {
          description: "No data request was made.",
        })
      }
    >
      Try again
    </Button>
  );
}

export function ToastExamples() {
  return (
    <div className="flex flex-wrap gap-3">
      <Button
        variant="outline"
        onClick={() =>
          toast.success("Example saved.", {
            description: "Design demonstration only.",
          })
        }
      >
        Show success toast
      </Button>
      <Button
        variant="ghost"
        onClick={() =>
          toast("Example changes updated.", {
            description: "No business data was changed.",
          })
        }
      >
        Show neutral toast
      </Button>
    </div>
  );
}
