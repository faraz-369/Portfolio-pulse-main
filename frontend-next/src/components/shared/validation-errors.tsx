import type { ValidationError } from "@/lib/api/types";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

/**
 * Renders the row-level errors returned by the validation engine. Rules are
 * stable identifiers from `processing.py`, so grouping by rule is meaningful
 * and does not depend on message wording.
 */
export function ValidationErrors({
  errors,
  limit = 100,
}: {
  errors: ValidationError[];
  limit?: number;
}) {
  const counts = new Map<string, number>();
  for (const error of errors) {
    counts.set(error.rule, (counts.get(error.rule) ?? 0) + 1);
  }

  return (
    <div className="space-y-4">
      <ul className="flex flex-wrap gap-2">
        {[...counts.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([rule, count]) => (
            <li
              key={rule}
              className="inline-flex items-center gap-1.5 rounded-full bg-danger-soft px-2.5 py-1 text-xs text-danger"
            >
              <span className="font-medium">{rule.replace(/_/g, " ")}</span>
              <span className="num opacity-80">×{count}</span>
            </li>
          ))}
      </ul>

      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16 text-right">Row</TableHead>
              <TableHead>Column</TableHead>
              <TableHead className="hidden md:table-cell">Value</TableHead>
              <TableHead>Rule</TableHead>
              <TableHead>Message</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {errors.slice(0, limit).map((error, index) => (
              <TableRow key={`${error.rule}-${error.row}-${error.column}-${index}`}>
                <TableCell className="num text-right text-muted-foreground">
                  {error.row ?? "—"}
                </TableCell>
                <TableCell className="num text-muted-foreground">
                  {error.column ?? "—"}
                </TableCell>
                <TableCell className="num hidden max-w-40 truncate text-muted-foreground md:table-cell">
                  {error.value ?? "—"}
                </TableCell>
                <TableCell className="whitespace-nowrap text-foreground">
                  {error.rule.replace(/_/g, " ")}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {error.message}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {errors.length > limit ? (
        <p className="text-xs text-muted-foreground">
          Showing the first {limit} of {errors.length} errors.
        </p>
      ) : null}
    </div>
  );
}
