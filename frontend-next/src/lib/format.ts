const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/**
 * Currency is a display convention, not a modelled attribute: the backend has
 * no currency column. Configurable so the demo is not silently hard-coded, and
 * documented as a limitation rather than presented as multi-currency support.
 */
const CURRENCY_SYMBOL = process.env.NEXT_PUBLIC_CURRENCY_SYMBOL ?? "$";

const DECIMAL_PATTERN = /^-?\d+(\.\d+)?$/;

export function formatPeriod(
  period: { year: number; month: number } | null | undefined,
): string {
  if (!period) return "—";
  const month = MONTHS_SHORT[period.month - 1];
  if (!month) return `${period.year}-${String(period.month).padStart(2, "0")}`;
  return `${month} ${period.year}`;
}

export function formatPeriodLong(
  period: { year: number; month: number } | null | undefined,
): string {
  if (!period) return "—";
  const month = MONTHS_LONG[period.month - 1];
  if (!month) return `${period.year}-${String(period.month).padStart(2, "0")}`;
  return `${month} ${period.year}`;
}

export function monthName(month: number): string {
  return MONTHS_LONG[month - 1] ?? String(month);
}

/**
 * Formats a decimal string exactly, without converting to a float. The API
 * sends money as a string precisely so binary rounding cannot enter the
 * display path.
 */
export function formatMoney(value: string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  if (!DECIMAL_PATTERN.test(value)) return value;

  const negative = value.startsWith("-");
  const body = negative ? value.slice(1) : value;
  const [integer, fraction = ""] = body.split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const decimals = fraction.padEnd(2, "0").slice(0, 2);

  return `${negative ? "-" : ""}${CURRENCY_SYMBOL}${grouped}.${decimals}`;
}

export function formatCount(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatPercent(
  numerator: number | null | undefined,
  denominator: number | null | undefined,
): string {
  if (
    numerator === null ||
    numerator === undefined ||
    denominator === null ||
    denominator === undefined ||
    denominator === 0
  ) {
    return "—";
  }
  return `${Math.round((numerator / denominator) * 100)}%`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 60 * 60],
  ["month", 30 * 24 * 60 * 60],
  ["day", 24 * 60 * 60],
  ["hour", 60 * 60],
  ["minute", 60],
];

export function formatRelative(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const formatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

  for (const [unit, size] of RELATIVE_UNITS) {
    if (Math.abs(seconds) >= size) {
      return formatter.format(Math.round(seconds / size), unit);
    }
  }
  return formatter.format(seconds, "second");
}

export function initials(fullName: string): string {
  return fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function pluralize(count: number, singular: string, plural?: string) {
  return count === 1 ? singular : (plural ?? `${singular}s`);
}
