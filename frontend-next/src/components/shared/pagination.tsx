import Link from "next/link";

import { formatCount } from "@/lib/format";
import { Button } from "@/components/ui/button";

export function Pagination({
  noun,
  offset,
  limit,
  total,
  hrefForOffset,
}: {
  noun: string;
  offset: number;
  limit: number;
  total: number;
  hrefForOffset: (offset: number) => string;
}) {
  const start = total === 0 ? 0 : offset + 1;
  const end = Math.min(offset + limit, total);

  return (
    <nav
      aria-label={`${noun} pages`}
      className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground"
    >
      <p>
        Showing {formatCount(start)}–{formatCount(end)} of {formatCount(total)}{" "}
        {noun}
      </p>
      <div className="flex gap-2">
        {offset > 0 ? (
          <Button
            variant="outline"
            size="sm"
            render={<Link href={hrefForOffset(Math.max(0, offset - limit))} />}
          >
            Previous
          </Button>
        ) : null}
        {offset + limit < total ? (
          <Button
            variant="outline"
            size="sm"
            render={<Link href={hrefForOffset(offset + limit)} />}
          >
            Next
          </Button>
        ) : null}
      </div>
    </nav>
  );
}
