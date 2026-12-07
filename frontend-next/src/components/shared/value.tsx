import { formatCount, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Renders the decimal string exactly as the API sent it. `null` means "not
 * reported" and is never turned into zero.
 */
export function Money({
  value,
  className,
}: {
  value: string | null | undefined;
  className?: string;
}) {
  const missing = value === null || value === undefined;
  return (
    <span
      className={cn("num", missing && "text-muted-foreground", className)}
      title={missing ? "Not reported" : undefined}
    >
      {formatMoney(value)}
    </span>
  );
}

export function Count({
  value,
  className,
}: {
  value: number | null | undefined;
  className?: string;
}) {
  const missing = value === null || value === undefined;
  return (
    <span
      className={cn("num", missing && "text-muted-foreground", className)}
      title={missing ? "Not reported" : undefined}
    >
      {formatCount(value)}
    </span>
  );
}
