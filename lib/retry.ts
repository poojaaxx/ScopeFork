export function retryAfterSeconds(value: string | null, now = Date.now()): number {
  if (!value) return 60;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric >= 0) return Math.max(1, Math.ceil(numeric));
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(1, Math.ceil((date - now) / 1000)) : 60;
}
