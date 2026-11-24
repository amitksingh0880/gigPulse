/* v8 ignore start */
import type { Opportunity, EvaluationResult, OpportunityWithEval } from '../types/index.js';
import { escapeHtml } from '../utils/registry.js';
/* v8 ignore stop */

export { escapeHtml };

/**
 * Formats an Opportunity Alert Card into Telegram HTML.
 */
export function formatOpportunityCard(opp: Opportunity, evalResult: EvaluationResult): string {
  const scorePercent = Math.round(evalResult.score);
  const platform = escapeHtml(opp.platform.toUpperCase());
  const track = escapeHtml(opp.track.toUpperCase());
  const title = escapeHtml(opp.title);
  const company = escapeHtml(opp.company);
  const compensation = escapeHtml(opp.compensation?.trim() ? opp.compensation : 'Unspecified');
  const method = escapeHtml(opp.applyMethod);
  const fitReason = escapeHtml(evalResult.fitReason);
  const proposal = escapeHtml(evalResult.proposal);

  return [
    `🎯 <b>Opportunity Alert (${scorePercent}% Match)</b>`,
    ``,
    `💼 <b>${title}</b>`,
    `🏢 <b>Company:</b> ${company}`,
    `🌐 <b>Platform:</b> ${platform} [${track}]`,
    `💰 <b>Compensation:</b> ${compensation}`,
    `📬 <b>Apply Method:</b> ${method}`,
    ``,
    `📋 <b>Problem Summary:</b>`,
    `${fitReason}`,
    ``,
    `💡 <b>Proposed Approach:</b>`,
    `${proposal}`,
  ].join('\n');
}

/**
 * Formats Morning Digest message for held opportunities queued during quiet hours.
 */
export function formatMorningDigest(
  items: Array<{ opp: Opportunity; evalResult: EvaluationResult }>
): string {
  if (items.length === 0) {
    return `🌅 <b>GigPulse Morning Digest</b>\n\nNo held opportunities overnight.`;
  }

  const lines = [
    `🌅 <b>GigPulse Morning Digest</b>`,
    `<i>${items.length} held opportunit${items.length === 1 ? 'y' : 'ies'} queued during quiet hours:</i>`,
    ``,
  ];

  items.forEach((item, index) => {
    const score = Math.round(item.evalResult.score);
    const title = escapeHtml(item.opp.title);
    const platform = escapeHtml(item.opp.platform.toUpperCase());
    const comp = escapeHtml(item.opp.compensation?.trim() ? item.opp.compensation : 'N/A');
    const id = escapeHtml(item.opp.id);

    lines.push(
      `${index + 1}. 🎯 <b>[${score}%]</b> ${title}`,
      `   🌐 ${platform} | 💰 ${comp}`,
      `   🆔 <code>${id}</code>`,
      ``
    );
  });

  lines.push(`Use <code>/status &lt;id&gt; APPLIED</code> or interact with alert cards.`);
  return lines.join('\n');
}

/**
 * Formats pipeline metrics breakdown for the /stats command.
 */
export function formatStatsMessage(stats: {
  total: number;
  applied: number;
  interviewing: number;
  won: number;
  closed: number;
  [key: string]: number;
}): string {
  const successRate = stats.applied > 0 ? ((stats.won / stats.applied) * 100).toFixed(1) : '0.0';

  return [
    `📊 <b>GigPulse Pipeline Statistics</b>`,
    ``,
    `• <b>Total Opportunities:</b> ${stats.total}`,
    `• <b>🚀 Applied:</b> ${stats.applied}`,
    `• <b>💬 Interviewing:</b> ${stats.interviewing}`,
    `• <b>🏆 Won:</b> ${stats.won}`,
    `• <b>❌ Closed / Dismissed:</b> ${stats.closed}`,
    `• <b>📈 Win Rate:</b> ${successRate}%`,
  ].join('\n');
}

/**
 * Formats proposal text inside an HTML pre/code block for 1-tap mobile copying.
 */
export function formatProposalCopy(proposal: string): string {
  return `<pre><code>${escapeHtml(proposal)}</code></pre>`;
}

/**
 * Formats history of recent opportunities for the /history command.
 */
export function formatHistoryMessage(opps: OpportunityWithEval[]): string {
  if (opps.length === 0) {
    return `📜 <b>Opportunity History</b>\n\nNo opportunities found.`;
  }

  const lines = [`📜 <b>Recent Opportunities:</b>`, ``];
  opps.forEach((opp, i) => {
    const title = escapeHtml(opp.title);
    const status = escapeHtml(opp.status ?? 'DISCOVERED');
    const platform = escapeHtml(opp.platform.toUpperCase());
    const id = escapeHtml(opp.id);

    lines.push(
      `${i + 1}. <b>${title}</b>`,
      `   Status: <code>${status}</code> | ${platform}`,
      `   ID: <code>${id}</code>`,
      ``
    );
  });
  return lines.join('\n');
}
