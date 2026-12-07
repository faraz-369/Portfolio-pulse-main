export function parseOffset(value?: string): number {
  if (!value) return 0;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
}

export function clampOffset(
  offset: number,
  total: number | null,
  pageSize: number,
): number {
  if (total === null || total === 0) return 0;
  if (offset >= total) return Math.floor((total - 1) / pageSize) * pageSize;
  return Math.floor(offset / pageSize) * pageSize;
}
