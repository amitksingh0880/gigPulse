/* v8 ignore start */
// Central Registry of Shared Constants and Regex Patterns
/* v8 ignore stop */

export const EMAIL_REGEX = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i;
export const SALARY_REGEX = /(\$[\d,]+[kK]?\s*-\s*\$[\d,]+[kK]?|\$[\d,]+[kK]?(\/yr|\/hr)?|\€[\d,]+[kK]?|\£[\d,]+[kK]?)/i;
export const CONTRACT_OR_FREELANCE_REGEX = /contract|freelance|contractor|part-time|consultant/i;

export const VALID_EVALUATION_STATUSES = [
  'DISCOVERED',
  'ALERTED',
  'APPLIED',
  'INTERVIEWING',
  'WON',
  'CLOSED',
  'HELD',
] as const;

export const CSV_EXPORT_HEADERS = [
  'Title',
  'Platform',
  'Track',
  'Company',
  'ApplyMethod',
  'Compensation',
  'Status',
  'Score',
  'FitReason',
  'Url',
  'PostedAt',
  'CreatedAt',
  'UpdatedAt',
  'ProposalText',
  'Notes',
] as const;

/**
 * Escapes a single CSV cell value according to RFC 4180 rules:
 * - Wrap with double quotes if contains commas, double quotes, newlines, or carriage returns.
 * - Double quotes inside are escaped by doubling them ("").
 */
export function escapeCsvField(value?: string | number | null): string {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Extracts the first email address found in the given text, or null if none.
 */
export function extractEmail(text: string): string | null {
  const match = text.match(EMAIL_REGEX);
  return match ? match[1] : null;
}

/**
 * Extracts salary or compensation string matching common salary patterns, or null if none.
 */
export function extractSalary(text: string): string | null {
  const match = text.match(SALARY_REGEX);
  return match ? match[1] : null;
}

/**
 * Checks whether the text indicates freelance, contract, or contractor roles.
 */
export function isContractOrFreelance(text: string): boolean {
  return CONTRACT_OR_FREELANCE_REGEX.test(text);
}

/**
 * Escapes characters for Telegram and general HTML formatting.
 */
export function escapeHtml(text?: string | null): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Extracts numeric budget or compensation upper-bound from a string, or null if none.
 * Handles single amounts, k multipliers ($120k -> 120000), ranges ($50 - $80 -> 80),
 * and various currency prefixes/suffixes.
 */
export function extractNumericBudget(text: string): number | null {
  if (!text || typeof text !== 'string') return null;

  const hasCurrencyIndicator = /[\$€£]|usd|eur|gbp|\/hr|\/yr|fixed|budget|rate|salary|compensation/i.test(text);
  if (!hasCurrencyIndicator) {
    return null;
  }

  const matches = text.matchAll(/(?:[\$€£]|USD\s*)?(\d{1,3}(?:,\d{3})*|\d+)(?:\.\d+)?\s*([kK])?(?:\s*(?:USD|EUR|GBP))?/gi);
  let maxVal: number | null = null;

  for (const match of matches) {
    const rawDigits = match[1].replace(/,/g, '');
    const num = parseFloat(rawDigits);
    if (!isNaN(num) && num > 0) {
      const isK = Boolean(match[2]);
      const value = isK ? num * 1000 : num;
      const matchIndex = match.index ?? 0;
      const preceding = text.substring(Math.max(0, matchIndex - 8), matchIndex);
      const following = text.substring(matchIndex + match[0].length, Math.min(text.length, matchIndex + match[0].length + 8));
      const hasDirectContext =
        /[\$€£]|usd|eur|gbp/i.test(match[0]) ||
        /[\$€£]|usd|budget|rate/i.test(preceding) ||
        /([kK]|\/hr|\/yr|fixed|usd|eur|gbp)/i.test(following) ||
        isK;

      if (hasDirectContext) {
        if (maxVal === null || value > maxVal) {
          maxVal = value;
        }
      }
    }
  }

  return maxVal;
}
