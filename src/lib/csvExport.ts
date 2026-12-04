/**
 * CSV cell escaping for exports.
 *
 * - Text cells are wrapped in double quotes, with embedded quotes doubled.
 * - A cell that would be read as a formula by a spreadsheet (first character
 *   `=`, `+`, `-`, `@`, tab or carriage return) gets a leading single quote.
 */
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function escapeCsvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (FORMULA_PREFIX.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
