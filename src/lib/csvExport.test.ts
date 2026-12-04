import { describe, it, expect } from 'vitest';
import { escapeCsvCell } from './csvExport';

describe('escapeCsvCell', () => {
  it('wraps plain text in quotes', () => {
    expect(escapeCsvCell('Aphex Twin')).toBe('"Aphex Twin"');
  });

  it('doubles embedded double quotes', () => {
    expect(escapeCsvCell('The "Best" Of')).toBe('"The ""Best"" Of"');
  });

  it('keeps commas and newlines inside the quotes', () => {
    expect(escapeCsvCell('a,b\nc')).toBe('"a,b\nc"');
  });

  it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\tx', '\rx'])('prefixes a quote to %j', (v) => {
    expect(escapeCsvCell(v)).toBe(`"'${v}"`);
  });

  it('escapes quotes after prefixing', () => {
    expect(escapeCsvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
  });

  it('does not prefix text that merely contains these characters', () => {
    expect(escapeCsvCell('a=b - c')).toBe('"a=b - c"');
  });

  it('renders null and undefined as empty', () => {
    expect(escapeCsvCell(null)).toBe('""');
    expect(escapeCsvCell(undefined)).toBe('""');
  });
});
