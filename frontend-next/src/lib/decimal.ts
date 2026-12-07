/**
 * Decimal-string arithmetic for *presentation only*.
 *
 * The backend computes every aggregate (revenue, expenses, profit, totals).
 * The one derived number the UI shows is "change vs previous period", which is
 * the difference between two values the server already approved. Doing it with
 * BigInt on the string form keeps the financial rule "never use binary floats"
 * intact.
 */

const DECIMAL_PATTERN = /^(-?)(\d+)(?:\.(\d{1,6}))?$/;

function toHundredths(value: string): bigint | null {
  const match = DECIMAL_PATTERN.exec(value.trim());
  if (!match) return null;

  const [, sign, integer, fraction = ""] = match;
  const scaled = BigInt(integer) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2));
  return sign === "-" ? -scaled : scaled;
}

function fromHundredths(value: bigint): string {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const integer = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${integer}.${fraction}`;
}

/** Returns a - b, or null when either operand is not a decimal string. */
export function subtractMoney(a: string, b: string): string | null {
  const left = toHundredths(a);
  const right = toHundredths(b);
  if (left === null || right === null) return null;
  return fromHundredths(left - right);
}

export function moneySign(value: string): "positive" | "negative" | "zero" {
  const scaled = toHundredths(value);
  if (scaled === null || scaled === 0n) return "zero";
  return scaled < 0n ? "negative" : "positive";
}
