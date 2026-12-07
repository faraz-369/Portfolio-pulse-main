import { Info } from "lucide-react";

import type { PeriodCount } from "@/lib/api/types";
import { formatPeriod } from "@/lib/format";

/**
 * Portfolio totals are "latest approved report per company". When companies
 * last reported different months, comparing the totals as if they were one
 * period is wrong — so the UI says so, with the breakdown.
 */
export function CoverageBanner({ periods }: { periods: PeriodCount[] }) {
  if (periods.length <= 1) return null;

  const breakdown = periods
    .slice()
    .sort((a, b) => b.year - a.year || b.month - a.month)
    .map((period) => `${formatPeriod(period)} (${period.company_count})`)
    .join(", ");

  return (
    <div
      role="note"
      className="flex items-start gap-2 rounded-lg border border-info/20 bg-info-soft px-3 py-2.5 text-xs text-info"
    >
      <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
      <p>
        <span className="font-medium">
          These totals combine each company&apos;s latest approved report.
        </span>{" "}
        Companies last reported in different periods — {breakdown} — so the
        figures are not a single-month snapshot.
      </p>
    </div>
  );
}
