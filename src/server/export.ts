/* v8 ignore start */
import { OpportunityWithEval } from '../types/index.js';
import { CSV_EXPORT_HEADERS, escapeCsvField } from '../utils/registry.js';
/* v8 ignore stop */

/**
 * Formats a list of opportunities with evaluations into standard RFC 4180 CSV text.
 */
export function formatOpportunitiesCsv(opportunities: OpportunityWithEval[]): string {
  const headerLine = CSV_EXPORT_HEADERS.join(',');
  const lines: string[] = [headerLine];

  for (const opp of opportunities) {
    const postedAtStr =
      opp.postedAt instanceof Date ? opp.postedAt.toISOString() : (opp.postedAt ?? '');
    const createdAtStr =
      opp.createdAt instanceof Date ? opp.createdAt.toISOString() : (opp.createdAt ?? '');
    const updatedAtStr =
      opp.evaluation?.updatedAt instanceof Date
        ? opp.evaluation.updatedAt.toISOString()
        : (opp.evaluation?.updatedAt ?? '');

    const statusStr = opp.status ?? opp.evaluation?.status ?? '';
    const scoreVal =
      opp.score !== null && opp.score !== undefined
        ? opp.score
        : (opp.evaluation?.score ?? '');
    const fitReasonStr = opp.fitReason ?? opp.evaluation?.fitReason ?? '';
    const proposalStr = opp.proposalText ?? opp.evaluation?.proposalText ?? '';
    const notesStr = opp.notes ?? opp.evaluation?.notes ?? '';

    const row = [
      escapeCsvField(opp.title),
      escapeCsvField(opp.platform),
      escapeCsvField(opp.track),
      escapeCsvField(opp.company),
      escapeCsvField(opp.applyMethod),
      escapeCsvField(opp.compensation),
      escapeCsvField(statusStr),
      escapeCsvField(scoreVal),
      escapeCsvField(fitReasonStr),
      escapeCsvField(opp.url),
      escapeCsvField(postedAtStr),
      escapeCsvField(createdAtStr),
      escapeCsvField(updatedAtStr),
      escapeCsvField(proposalStr),
      escapeCsvField(notesStr),
    ];

    lines.push(row.join(','));
  }

  return lines.join('\r\n') + '\r\n';
}
