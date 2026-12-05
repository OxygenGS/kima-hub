const MAX_LIMIT = 10000;

/** A page size from a query value: `fallback` when absent or not a number, between 1 and 10000. */
export function parseLimit(raw: unknown, fallback: number): number {
  // A negative LIMIT is a Postgres error (500) and a negative Prisma `take`
  // reads backwards, so anything below 1 is clamped rather than passed through.
  return Math.max(1, Math.min(parseInt(raw as string, 10) || fallback, MAX_LIMIT));
}

/** A row offset from a query value: 0 when absent, not a number, or negative. */
export function parseOffset(raw: unknown): number {
  return Math.max(0, parseInt(raw as string, 10) || 0);
}
