// PostgREST may return a UTC offset instead of the ISO Z suffix.
export function confirmedStamp(expected: string, actual: unknown, error: unknown): boolean {
  return !error && typeof actual === 'string' && Date.parse(actual) === Date.parse(expected);
}
