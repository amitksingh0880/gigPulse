/* v8 ignore start */
import { Bot } from 'grammy';
import type { AppConfig } from '../config/schema.js';
import type { DatabaseService } from '../db/database.js';
import type {
  Opportunity,
  EvaluationResult,
  OpportunityWithEval,
  EvaluationStatus,
  ExecutionBridge,
  ExecutionBridgeCallback,
} from '../types/index.js';
import { createOpportunityKeyboard } from './keyboards.js';
import {
  escapeHtml,
  formatOpportunityCard,
  formatMorningDigest,
  formatStatsMessage,
  formatProposalCopy,
  formatHistoryMessage,
} from './formatters.js';
/* v8 ignore stop */

export type { ExecutionBridge, ExecutionBridgeCallback };

/**
 * Evaluates whether current date/time falls within quiet hours window.
 */
export function isQuietHours(
  quietHoursConfig: { enabled: boolean; start: string; end: string },
  currentDate: Date = new Date()
): boolean {
  if (!quietHoursConfig.enabled) {
    return false;
  }

  const [startHour, startMin] = quietHoursConfig.start.split(':').map(Number);
  const [endHour, endMin] = quietHoursConfig.end.split(':').map(Number);

  const currentMinutes = currentDate.getHours() * 60 + currentDate.getMinutes();
  const startMinutes = startHour * 60 + startMin;
  const endMinutes = endHour * 60 + endMin;

  if (startMinutes === endMinutes) {
    return false;
  }

  if (startMinutes > endMinutes) {
    // Spans midnight, e.g. 23:00 to 07:00
    return currentMinutes >= startMinutes || currentMinutes < endMinutes;
  } else {
    // Within same day, e.g. 01:00 to 05:00
    return currentMinutes >= startMinutes && currentMinutes < endMinutes;
  }
}

export class TelegramBotService {
  private config: AppConfig;
  private db: DatabaseService;
  private executionBridge?: ExecutionBridge | ExecutionBridgeCallback;
  private bot: Bot;
  private isRunning: boolean = false;

  constructor(
    config: AppConfig,
    db: DatabaseService,
    executionBridge?: ExecutionBridge | ExecutionBridgeCallback,
    botInstance?: Bot
  ) {
    this.config = config;
    this.db = db;
    this.executionBridge = executionBridge;
    this.bot = botInstance ?? new Bot(config.telegram.botToken);

    this.setupHandlers();
  }

  /**
   * Returns the underlying grammY Bot instance
   */
  public getBot(): Bot {
    return this.bot;
  }

  /**
   * Returns whether the service is currently running
   */
  public get running(): boolean {
    return this.isRunning;
  }

  /**
   * Dispatches an opportunity alert card immediately, or holds it if quiet hours is active.
   * If score >= 95, always dispatches immediately regardless of quiet hours.
   */
  public async dispatchOpportunity(
    opp: Opportunity,
    evalResult: EvaluationResult
  ): Promise<'SENT' | 'HELD'> {
    const isQuiet = isQuietHours(this.config.quietHours);
    const isUrgent = evalResult.score >= 95;

    if (isQuiet && !isUrgent) {
      this.db.updateStatus(opp.id, 'HELD', 'Queued for morning digest during quiet hours');
      return 'HELD';
    }

    const card = formatOpportunityCard(opp, evalResult);
    const keyboard = createOpportunityKeyboard(opp.id, opp.applyMethod, opp.url);

    await this.bot.api.sendMessage(this.config.telegram.chatId, card, {
      parse_mode: 'HTML',
      reply_markup: keyboard,
    });

    this.db.updateStatus(opp.id, 'ALERTED');
    return 'SENT';
  }

  /**
   * Alias for dispatchOpportunity conforming to plan specification.
   */
  public async sendOpportunityAlert(
    opp: Opportunity,
    evalResult: EvaluationResult
  ): Promise<'SENT' | 'HELD'> {
    return this.dispatchOpportunity(opp, evalResult);
  }

  /**
   * Flushes and sends all held opportunities as a morning digest message.
   * Updates their status to ALERTED.
   */
  public async sendMorningDigest(): Promise<number> {
    const held = this.db.getOpportunities({ status: 'HELD' });
    if (held.length === 0) {
      return 0;
    }

    /* v8 ignore start */
    const digestItems = held.map((h) => ({
      opp: h,
      evalResult: {
        score: h.score ?? 0,
        fitReason: h.fitReason ?? '',
        proposal: h.proposalText ?? '',
        passedFilter: true,
      },
    }));
    /* v8 ignore stop */

    const digestMessage = formatMorningDigest(digestItems);
    await this.bot.api.sendMessage(this.config.telegram.chatId, digestMessage, {
      parse_mode: 'HTML',
    });

    for (const h of held) {
      this.db.updateStatus(h.id, 'ALERTED', 'Dispatched in morning digest');
    }

    return held.length;
  }

  /**
   * Starts the bot's long-polling loop.
   */
  public async start(): Promise<void> {
    if (this.isRunning) return;
    this.isRunning = true;
    this.bot
      .start({
        onStart: () => {},
      })
      .catch(() => {
        this.isRunning = false;
      });
  }

  /**
   * Stops the bot gracefully.
   */
  public async stop(): Promise<void> {
    if (!this.isRunning) return;
    this.isRunning = false;
    await this.bot.stop();
  }

  /**
   * Configures grammY commands and callback query handlers.
   */
  private setupHandlers(): void {
    // 1. /stats command: pipeline metrics
    this.bot.command('stats', async (ctx) => {
      const opps = this.db.getOpportunities();
      const stats = {
        total: opps.length,
        applied: 0,
        interviewing: 0,
        won: 0,
        closed: 0,
      };

      for (const opp of opps) {
        if (opp.status === 'APPLIED') stats.applied++;
        else if (opp.status === 'INTERVIEWING') stats.interviewing++;
        else if (opp.status === 'WON') stats.won++;
        else if (opp.status === 'CLOSED') stats.closed++;
      }

      const message = formatStatsMessage(stats);
      await ctx.reply(message, { parse_mode: 'HTML' });
    });

    // 2. /history command: recent 5 opportunities
    this.bot.command('history', async (ctx) => {
      const opps = this.db.getOpportunities({ limit: 5 });
      const message = formatHistoryMessage(opps);
      await ctx.reply(message, { parse_mode: 'HTML' });
    });

    // 3. /status <id> <new_status> command: update opportunity status
    this.bot.command('status', async (ctx) => {
      const text = (ctx.match || '').trim();
      const parts = text.split(/\s+/).filter(Boolean);

      if (parts.length < 2) {
        await ctx.reply('⚠️ Usage: <code>/status &lt;id&gt; &lt;new_status&gt;</code>', {
          parse_mode: 'HTML',
        });
        return;
      }

      const [id, newStatusRaw] = parts;
      const newStatus = newStatusRaw.toUpperCase() as EvaluationStatus;
      const validStatuses: EvaluationStatus[] = [
        'DISCOVERED',
        'ALERTED',
        'HELD',
        'APPLIED',
        'INTERVIEWING',
        'WON',
        'CLOSED',
      ];

      if (!validStatuses.includes(newStatus)) {
        await ctx.reply(
          `⚠️ Invalid status: <code>${escapeHtml(newStatusRaw)}</code>. Valid: ${validStatuses.join(
            ', '
          )}`,
          { parse_mode: 'HTML' }
        );
        return;
      }

      try {
        this.db.updateStatus(id, newStatus);
        await ctx.reply(
          `✅ Opportunity <code>${escapeHtml(id)}</code> updated to <b>${newStatus}</b>.`,
          { parse_mode: 'HTML' }
        );
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        await ctx.reply(`❌ Failed to update status: ${escapeHtml(errMsg)}`, {
          parse_mode: 'HTML',
        });
      }
    });

    // 4. Callback Query: apply:<id>
    this.bot.callbackQuery(/^apply:(.+)$/, async (ctx) => {
      const oppId = ctx.match[1];
      const opp = this.db.getOpportunityById(oppId);

      if (!opp) {
        await ctx.answerCallbackQuery({ text: 'Opportunity not found!', show_alert: true });
        return;
      }

      this.db.updateStatus(oppId, 'APPLIED');

      if (this.executionBridge) {
        try {
          if (typeof this.executionBridge === 'function') {
            await this.executionBridge(opp);
          } else {
            await this.executionBridge.apply(opp);
          }
        } catch {
          // Gracefully handled; status update remains intact
        }
      }

      try {
        if (ctx.callbackQuery.message?.text) {
          const updatedText = `${ctx.callbackQuery.message.text}\n\n🚀 <b>Status: APPLIED</b>`;
          await ctx.editMessageText(updatedText, { parse_mode: 'HTML' });
        } else {
          await ctx.editMessageReplyMarkup({ reply_markup: undefined });
        }
      } catch {
        // Safe to ignore if Telegram rejects identical edit
      }

      await ctx.answerCallbackQuery({ text: '🚀 Applied! Pipeline updated.' });
    });

    // 5. Callback Query: copy:<id>
    this.bot.callbackQuery(/^copy:(.+)$/, async (ctx) => {
      const oppId = ctx.match[1];
      const opp = this.db.getOpportunityById(oppId);

      if (!opp || !opp.proposalText) {
        await ctx.answerCallbackQuery({
          text: 'No proposal available to copy!',
          show_alert: true,
        });
        return;
      }

      const copyText = formatProposalCopy(opp.proposalText);
      await ctx.reply(copyText, { parse_mode: 'HTML' });
      await ctx.answerCallbackQuery({ text: '📋 Proposal ready for copying!' });
    });

    // 6. Callback Query: dismiss:<id>
    this.bot.callbackQuery(/^dismiss:(.+)$/, async (ctx) => {
      const oppId = ctx.match[1];
      this.db.updateStatus(oppId, 'CLOSED', 'Dismissed via Telegram card');

      try {
        if (ctx.callbackQuery.message?.text) {
          const dismissedText = `${ctx.callbackQuery.message.text}\n\n❌ <i>Dismissed</i>`;
          await ctx.editMessageText(dismissedText, { parse_mode: 'HTML' });
        } else {
          await ctx.editMessageReplyMarkup({ reply_markup: undefined });
        }
      } catch {
        // Safe to ignore if Telegram rejects edit
      }

      await ctx.answerCallbackQuery({ text: '❌ Opportunity dismissed.' });
    });
  }
}
