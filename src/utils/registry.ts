/* v8 ignore start */
// Central Registry of Shared Constants and Regex Patterns
/* v8 ignore stop */

export const EMAIL_REGEX = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i;
export const SALARY_REGEX = /(\$[\d,]+[kK]?\s*-\s*\$[\d,]+[kK]?|\$[\d,]+[kK]?(\/yr|\/hr)?|\€[\d,]+[kK]?|\£[\d,]+[kK]?)/i;
export const CONTRACT_OR_FREELANCE_REGEX = /contract|freelance|contractor|part-time|consultant/i;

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
