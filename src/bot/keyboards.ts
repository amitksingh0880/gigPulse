/* v8 ignore start */
import { InlineKeyboard } from 'grammy';
import type { ApplyMethod } from '../types/index.js';
/* v8 ignore stop */

/**
 * Generates an interactive inline keyboard for opportunity alert cards.
 * - [🚀 1-Click Apply] (callback: `apply:<id>`)
 * - [📋 Copy Proposal] (callback: `copy:<id>`)
 * - [❌ Dismiss] (callback: `dismiss:<id>`)
 * - If direct web apply (`web_form`), also includes [🔗 View Post] (url: `url`)
 */
export function createOpportunityKeyboard(
  oppId: string,
  applyMethod: ApplyMethod | string,
  url?: string
): InlineKeyboard {
  const keyboard = new InlineKeyboard()
    .text('🚀 1-Click Apply', `apply:${oppId}`)
    .text('📋 Copy Proposal', `copy:${oppId}`)
    .row()
    .text('❌ Dismiss', `dismiss:${oppId}`);

  if (applyMethod === 'web_form' && url && url.trim().length > 0) {
    keyboard.url('🔗 View Post', url.trim());
  }

  return keyboard;
}
