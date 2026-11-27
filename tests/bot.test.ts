import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Bot } from 'grammy';
import type { Update } from 'grammy/types';
import { createOpportunityKeyboard } from '../src/bot/keyboards.js';
import {
  escapeHtml,
  formatOpportunityCard,
  formatMorningDigest,
  formatStatsMessage,
  formatProposalCopy,
  formatHistoryMessage,
} from '../src/bot/formatters.js';
import { TelegramBotService, isQuietHours } from '../src/bot/telegram.js';
import { DatabaseService } from '../src/db/database.js';
import type { Opportunity, EvaluationResult, AppConfig } from '../src/types/index.js';

const mockBotInfo = {
  id: 123456789,
  is_bot: true as const,
  first_name: 'GigPulseTestBot',
  username: 'gigpulse_test_bot',
  can_join_groups: true as const,
  can_read_all_group_messages: false as const,
  supports_inline_queries: false as const,
  can_connect_to_business: false as const,
  has_main_web_app: false as const,
} as Bot['botInfo'];

function createMockConfig(): AppConfig {
  return {
    telegram: {
      botToken: '123456:TEST_BOT_TOKEN_ABCDEF',
      chatId: '987654321',
    },
    llm: {
      provider: 'custom',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
      apiKey: 'test-api-key',
      model: 'gemini-2.0-flash',
      temperature: 0.3,
    },
    quietHours: {
      enabled: false,
      start: '23:00',
      end: '07:00',
    },
    filtering: {
      minBudget: 100,
      bannedKeywords: [],
    },
    localOutreach: {
      enabled: false,
      cities: [],
      categories: [],
      maxDailyEmails: 20,
      searchRadiusKm: 15,
      senderName: 'Freelance Web Specialist',
      physicalAddress: 'Remote',
      pollIntervalMs: 21600000,
    },
  };
}

describe('Telegram Bot Keyboards', () => {
  it('creates keyboard with 1-click apply, copy proposal, and dismiss buttons', () => {
    const keyboard = createOpportunityKeyboard('opp_123', 'direct_email', 'https://example.com/job/123');
    const inlineButtons = keyboard.inline_keyboard;

    expect(inlineButtons.length).toBe(2);
    // Row 1
    expect(inlineButtons[0][0].text).toContain('1-Click Apply');
    expect('callback_data' in inlineButtons[0][0] && inlineButtons[0][0].callback_data).toBe('apply:opp_123');
    expect(inlineButtons[0][1].text).toContain('Copy Proposal');
    expect('callback_data' in inlineButtons[0][1] && inlineButtons[0][1].callback_data).toBe('copy:opp_123');

    // Row 2
    expect(inlineButtons[1][0].text).toContain('Dismiss');
    expect('callback_data' in inlineButtons[1][0] && inlineButtons[1][0].callback_data).toBe('dismiss:opp_123');
    // direct_email should NOT have View Post URL button
    expect(inlineButtons[1].length).toBe(1);
  });

  it('includes direct url button [🔗 View Post] for web_form apply method', () => {
    const keyboard = createOpportunityKeyboard('opp_456', 'web_form', 'https://upwork.com/jobs/456');
    const inlineButtons = keyboard.inline_keyboard;

    expect(inlineButtons.length).toBe(2);
    expect(inlineButtons[1].length).toBe(2);
    expect(inlineButtons[1][0].text).toContain('Dismiss');
    expect(inlineButtons[1][1].text).toContain('View Post');
    expect('url' in inlineButtons[1][1] && inlineButtons[1][1].url).toBe('https://upwork.com/jobs/456');
  });

  it('omits direct url button if web_form has empty url or undefined url', () => {
    const keyboardEmpty = createOpportunityKeyboard('opp_789', 'web_form', '');
    expect(keyboardEmpty.inline_keyboard[1].length).toBe(1);
    expect(keyboardEmpty.inline_keyboard[1][0].text).toContain('Dismiss');

    const keyboardUndefined = createOpportunityKeyboard('opp_789', 'web_form');
    expect(keyboardUndefined.inline_keyboard[1].length).toBe(1);

    const keyboardWhitespace = createOpportunityKeyboard('opp_789', 'web_form', '   ');
    expect(keyboardWhitespace.inline_keyboard[1].length).toBe(1);
  });
});

describe('Telegram Bot Formatters', () => {
  it('escapeHtml escapes dangerous HTML characters', () => {
    expect(escapeHtml('<script>alert("xss" & \'test\')</script>')).toBe(
      '&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;test&#39;)&lt;/script&gt;'
    );
    expect(escapeHtml('')).toBe('');
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml('Normal string 123')).toBe('Normal string 123');
  });

  it('formatOpportunityCard produces rich HTML with score badge, platform, compensation and proposal', () => {
    const opp: Opportunity = {
      id: 'opp_test_1',
      sourceId: 'src_1',
      platform: 'upwork',
      track: 'freelance',
      title: 'Full Stack Node/React Dev <Urgent>',
      company: 'Tech Corp & Co',
      description: 'Need assistance building MVP',
      compensation: '$5,000 fixed',
      url: 'https://upwork.com/job/1',
      applyMethod: 'web_form',
      postedAt: new Date().toISOString(),
    };

    const evalResult: EvaluationResult = {
      score: 92,
      fitReason: 'Strong alignment with Node & React stack',
      proposal: 'Hello! I have 7+ years building React/Node MVPs. Here is how I will deliver...',
      passedFilter: true,
    };

    const card = formatOpportunityCard(opp, evalResult);

    expect(card).toContain('🎯 <b>Opportunity Alert (92% Match)</b>');
    expect(card).toContain('💼 <b>Full Stack Node/React Dev &lt;Urgent&gt;</b>');
    expect(card).toContain('🏢 <b>Company:</b> Tech Corp &amp; Co');
    expect(card).toContain('🌐 <b>Platform:</b> UPWORK [FREELANCE]');
    expect(card).toContain('💰 <b>Compensation:</b> $5,000 fixed');
    expect(card).toContain('📬 <b>Apply Method:</b> web_form');
    expect(card).toContain('📋 <b>Problem Summary:</b>');
    expect(card).toContain('Strong alignment with Node &amp; React stack');
    expect(card).toContain('💡 <b>Proposed Approach:</b>');
    expect(card).toContain('Hello! I have 7+ years building React/Node MVPs.');
  });

  it('formatOpportunityCard handles missing or empty compensation', () => {
    const opp: Opportunity = {
      id: 'opp_test_2',
      sourceId: 'src_2',
      platform: 'hiring_cafe',
      track: 'job',
      title: 'Senior Backend Engineer',
      company: 'Acme',
      description: 'Job desc',
      compensation: '',
      url: 'https://hiring.cafe/job/2',
      applyMethod: 'direct_email',
      postedAt: new Date().toISOString(),
    };

    const evalResult: EvaluationResult = {
      score: 85,
      fitReason: 'Good fit',
      proposal: 'Cover letter text',
      passedFilter: true,
    };

    const card = formatOpportunityCard(opp, evalResult);
    expect(card).toContain('💰 <b>Compensation:</b> Unspecified');
  });

  it('formatMorningDigest handles empty items', () => {
    const digest = formatMorningDigest([]);
    expect(digest).toContain('Morning Digest');
    expect(digest).toContain('No held opportunities');
  });

  it('formatMorningDigest lists held opportunities with score and ID and fallback compensation', () => {
    const items = [
      {
        opp: {
          id: 'opp_held_1',
          sourceId: 's1',
          platform: 'upwork',
          track: 'freelance' as const,
          title: 'Vue 3 Specialist',
          company: 'Agency',
          description: 'Desc',
          compensation: '$80/hr',
          url: 'https://upwork.com',
          applyMethod: 'web_form' as const,
          postedAt: new Date().toISOString(),
        },
        evalResult: {
          score: 88,
          fitReason: 'Vue expert',
          proposal: 'Prop',
          passedFilter: true,
        },
      },
      {
        opp: {
          id: 'opp_held_2',
          sourceId: 's2',
          platform: 'remoteok',
          track: 'job' as const,
          title: 'Backend Dev',
          company: 'Startup',
          description: 'Desc',
          compensation: '', // empty comp -> fallback to N/A
          url: '',
          applyMethod: 'direct_email' as const,
          postedAt: new Date().toISOString(),
        },
        evalResult: {
          score: 80,
          fitReason: 'Fit',
          proposal: 'Prop 2',
          passedFilter: true,
        },
      },
    ];

    const digest = formatMorningDigest(items);
    expect(digest).toContain('Morning Digest');
    expect(digest).toContain('2 held opportunities queued');
    expect(digest).toContain('🎯 <b>[88%]</b> Vue 3 Specialist');
    expect(digest).toContain('<code>opp_held_1</code>');
    expect(digest).toContain('💰 N/A');

    const singleDigest = formatMorningDigest([items[0]]);
    expect(singleDigest).toContain('1 held opportunity queued');
  });

  it('formatStatsMessage calculates statistics and win rate', () => {
    const statsWithApplied = formatStatsMessage({
      total: 20,
      applied: 10,
      interviewing: 4,
      won: 2,
      closed: 3,
    });

    expect(statsWithApplied).toContain('Pipeline Statistics');
    expect(statsWithApplied).toContain('Total Opportunities:</b> 20');
    expect(statsWithApplied).toContain('Applied:</b> 10');
    expect(statsWithApplied).toContain('Interviewing:</b> 4');
    expect(statsWithApplied).toContain('Won:</b> 2');
    expect(statsWithApplied).toContain('Closed / Dismissed:</b> 3');
    expect(statsWithApplied).toContain('Win Rate:</b> 20.0%');

    const statsZeroApplied = formatStatsMessage({
      total: 5,
      applied: 0,
      interviewing: 0,
      won: 0,
      closed: 0,
    });
    expect(statsZeroApplied).toContain('Win Rate:</b> 0.0%');
  });

  it('formatProposalCopy wraps in pre and code tags', () => {
    const formatted = formatProposalCopy('Dear Client, <here is my bid & plan>');
    expect(formatted).toBe('<pre><code>Dear Client, &lt;here is my bid &amp; plan&gt;</code></pre>');
  });

  it('formatHistoryMessage handles empty and populated lists', () => {
    expect(formatHistoryMessage([])).toContain('No opportunities found');

    const formatted = formatHistoryMessage([
      {
        id: 'opp_h1',
        sourceId: 's1',
        platform: 'remoteok',
        track: 'job',
        title: 'DevOps Lead',
        company: 'Cloud Co',
        description: '',
        compensation: '$150k',
        url: '',
        applyMethod: 'direct_email',
        postedAt: '',
        status: 'INTERVIEWING',
      },
    ]);

    expect(formatted).toContain('Recent Opportunities');
    expect(formatted).toContain('DevOps Lead');
    expect(formatted).toContain('<code>INTERVIEWING</code>');
    expect(formatted).toContain('<code>opp_h1</code>');

    const formattedNoStatus = formatHistoryMessage([
      {
        id: 'opp_h2',
        sourceId: 's2',
        platform: 'upwork',
        track: 'freelance',
        title: 'Python Script',
        company: 'PyCo',
        description: '',
        compensation: '$100',
        url: '',
        applyMethod: 'web_form',
        postedAt: '',
        status: undefined,
      },
    ]);
    expect(formattedNoStatus).toContain('<code>DISCOVERED</code>');
  });
});

describe('Quiet Hours Logic', () => {
  it('returns false when quiet hours is disabled', () => {
    const config = { enabled: false, start: '23:00', end: '07:00' };
    const date = new Date(2026, 0, 1, 23, 30);
    expect(isQuietHours(config, date)).toBe(false);
  });

  it('evaluates window spanning midnight correctly (23:00 - 07:00)', () => {
    const config = { enabled: true, start: '23:00', end: '07:00' };

    // 23:30 -> within window
    expect(isQuietHours(config, new Date(2026, 0, 1, 23, 30))).toBe(true);
    // 02:00 -> within window
    expect(isQuietHours(config, new Date(2026, 0, 1, 2, 0))).toBe(true);
    // 06:59 -> within window
    expect(isQuietHours(config, new Date(2026, 0, 1, 6, 59))).toBe(true);
    // 07:00 -> morning, outside window
    expect(isQuietHours(config, new Date(2026, 0, 1, 7, 0))).toBe(false);
    // 14:00 -> outside window
    expect(isQuietHours(config, new Date(2026, 0, 1, 14, 0))).toBe(false);
    // 22:59 -> outside window
    expect(isQuietHours(config, new Date(2026, 0, 1, 22, 59))).toBe(false);
  });

  it('evaluates window within same day (01:00 - 05:00)', () => {
    const config = { enabled: true, start: '01:00', end: '05:00' };

    expect(isQuietHours(config, new Date(2026, 0, 1, 0, 30))).toBe(false);
    expect(isQuietHours(config, new Date(2026, 0, 1, 2, 0))).toBe(true);
    expect(isQuietHours(config, new Date(2026, 0, 1, 5, 0))).toBe(false);
  });

  it('returns false when start and end are identical', () => {
    const config = { enabled: true, start: '05:00', end: '05:00' };
    expect(isQuietHours(config, new Date(2026, 0, 1, 5, 0))).toBe(false);
  });
});

describe('TelegramBotService Dispatcher & Interactions', () => {
  let db: DatabaseService;
  let bot: Bot;
  let config: AppConfig;
  let apiCalls: Array<{ method: string; payload: Record<string, unknown> }>;

  beforeEach(() => {
    db = new DatabaseService(':memory:');
    db.init();

    bot = new Bot('mock-token', { botInfo: mockBotInfo });
    config = createMockConfig();
    apiCalls = [];

    // Mock all grammY API client network calls
    bot.api.config.use(async (_prev, method, payload) => {
      apiCalls.push({ method, payload: (payload || {}) as Record<string, unknown> });

      if (method === 'sendMessage' || method === 'editMessageText') {
        return {
          ok: true,
          result: {
            message_id: 999,
            date: Math.floor(Date.now() / 1000),
            chat: { id: 987654321, type: 'private', first_name: 'TestUser' },
            text: (payload as any)?.text ?? '',
          } as any,
        };
      }

      return { ok: true, result: true as any };
    });
  });

  it('dispatches opportunity card immediately when quiet hours disabled', async () => {
    const service = new TelegramBotService(config, db, undefined, bot);

    const opp: Opportunity = {
      id: 'opp_imm_1',
      sourceId: 'src_imm_1',
      platform: 'weworkremotely',
      track: 'job',
      title: 'Full Stack Engineer',
      company: 'Remote Co',
      description: 'Build web applications',
      compensation: '$120,000',
      url: 'https://weworkremotely.com/job/1',
      applyMethod: 'web_form',
      postedAt: new Date().toISOString(),
    };
    db.saveOpportunity(opp);

    const evalResult: EvaluationResult = {
      score: 82,
      fitReason: 'Strong match',
      proposal: 'Cover letter',
      passedFilter: true,
    };

    const status = await service.dispatchOpportunity(opp, evalResult);

    expect(status).toBe('SENT');
    expect(apiCalls.length).toBe(1);
    expect(apiCalls[0].method).toBe('sendMessage');
    expect(apiCalls[0].payload.chat_id).toBe('987654321');
    expect(String(apiCalls[0].payload.text)).toContain('Full Stack Engineer');

    const saved = db.getOpportunityById('opp_imm_1');
    expect(saved?.status).toBe('ALERTED');
  });

  it('holds opportunity when quiet hours active and score < 95', async () => {
    config.quietHours.enabled = true;
    config.quietHours.start = '00:00';
    config.quietHours.end = '23:59'; // Always active

    const service = new TelegramBotService(config, db, undefined, bot);

    const opp: Opportunity = {
      id: 'opp_held_1',
      sourceId: 'src_held_1',
      platform: 'upwork',
      track: 'freelance',
      title: 'Quick Bug Fix',
      company: 'Client X',
      description: 'Fix issue',
      compensation: '$200',
      url: 'https://upwork.com',
      applyMethod: 'marketplace_bid',
      postedAt: new Date().toISOString(),
    };
    db.saveOpportunity(opp);

    const evalResult: EvaluationResult = {
      score: 89, // < 95
      fitReason: 'Good match',
      proposal: 'Proposal text',
      passedFilter: true,
    };

    const status = await service.dispatchOpportunity(opp, evalResult);

    expect(status).toBe('HELD');
    expect(apiCalls.length).toBe(0);

    const saved = db.getOpportunityById('opp_held_1');
    expect(saved?.status).toBe('HELD');
  });

  it('dispatches immediately even during quiet hours if score >= 95 (urgent)', async () => {
    config.quietHours.enabled = true;
    config.quietHours.start = '00:00';
    config.quietHours.end = '23:59'; // Always active

    const service = new TelegramBotService(config, db, undefined, bot);

    const opp: Opportunity = {
      id: 'opp_urgent_1',
      sourceId: 'src_urgent_1',
      platform: 'upwork',
      track: 'freelance',
      title: 'Urgent AI Lead Architect ($15k budget)',
      company: 'Enterprise AI Corp',
      description: 'Need principal architect immediately',
      compensation: '$15,000',
      url: 'https://upwork.com/urgent',
      applyMethod: 'marketplace_bid',
      postedAt: new Date().toISOString(),
    };
    db.saveOpportunity(opp);

    const evalResult: EvaluationResult = {
      score: 97, // >= 95
      fitReason: 'Exceptional perfect fit',
      proposal: 'Architectural proposal...',
      passedFilter: true,
    };

    const status = await service.dispatchOpportunity(opp, evalResult);

    expect(status).toBe('SENT');
    expect(apiCalls.length).toBe(1);
    expect(apiCalls[0].method).toBe('sendMessage');

    const saved = db.getOpportunityById('opp_urgent_1');
    expect(saved?.status).toBe('ALERTED');
  });

  it('sendMorningDigest sends summary of all held opportunities and updates their status', async () => {
    const service = new TelegramBotService(config, db, undefined, bot);

    // No held items initially
    const countZero = await service.sendMorningDigest();
    expect(countZero).toBe(0);
    expect(apiCalls.length).toBe(0);

    // Insert 2 held opportunities (one with full eval, one without eval to test fallbacks)
    const opp1: Opportunity = {
      id: 'opp_h1',
      sourceId: 's1',
      platform: 'upwork',
      track: 'freelance',
      title: 'React Dev',
      company: 'C1',
      description: 'D1',
      compensation: '$3,000',
      url: '',
      applyMethod: 'web_form',
      postedAt: new Date().toISOString(),
    };
    const opp2: Opportunity = {
      id: 'opp_h2',
      sourceId: 's2',
      platform: 'remoteok',
      track: 'job',
      title: 'Node Lead',
      company: 'C2',
      description: 'D2',
      compensation: '$140k',
      url: '',
      applyMethod: 'direct_email',
      postedAt: new Date().toISOString(),
    };

    db.saveOpportunity(opp1);
    db.saveOpportunity(opp2);
    db.saveEvaluation({
      opportunityId: 'opp_h1',
      score: 85,
      fitReason: 'Reason 1',
      proposalText: 'Proposal 1',
      status: 'HELD',
    });
    // Set opp2 to HELD without evaluation fields
    db.updateStatus('opp_h2', 'HELD');

    const count = await service.sendMorningDigest();
    expect(count).toBe(2);
    expect(apiCalls.length).toBe(1);
    expect(apiCalls[0].method).toBe('sendMessage');
    expect(String(apiCalls[0].payload.text)).toContain('Morning Digest');

    expect(db.getOpportunityById('opp_h1')?.status).toBe('ALERTED');
    expect(db.getOpportunityById('opp_h2')?.status).toBe('ALERTED');
  });

  describe('Callback Queries', () => {
    it('handles apply:<id> callback: triggers execution bridge and updates message/status', async () => {
      const executionBridgeSpy = vi.fn().mockResolvedValue({ success: true });
      new TelegramBotService(config, db, { apply: executionBridgeSpy }, bot);

      const opp: Opportunity = {
        id: 'opp_cb_apply',
        sourceId: 'src_cb_1',
        platform: 'upwork',
        track: 'freelance',
        title: 'TypeScript Specialist',
        company: 'TypeCorp',
        description: 'Need TS dev',
        compensation: '$4,000',
        url: 'https://upwork.com',
        applyMethod: 'web_form',
        postedAt: new Date().toISOString(),
      };
      db.saveOpportunity(opp);
      db.saveEvaluation({
        opportunityId: 'opp_cb_apply',
        score: 90,
        fitReason: 'Fit',
        proposalText: 'My proposal',
        status: 'ALERTED',
      });

      const update: Update = {
        update_id: 101,
        callback_query: {
          id: 'cb_1',
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          chat_instance: 'inst_1',
          data: 'apply:opp_cb_apply',
          message: {
            message_id: 50,
            date: Math.floor(Date.now() / 1000),
            chat: { id: 987654321, type: 'private', first_name: 'TestUser' },
            text: 'Original Opportunity Alert Card Text',
          },
        },
      };

      await bot.handleUpdate(update);

      expect(executionBridgeSpy).toHaveBeenCalledTimes(1);
      expect(executionBridgeSpy).toHaveBeenCalledWith(expect.objectContaining({ id: 'opp_cb_apply' }));
      expect(db.getOpportunityById('opp_cb_apply')?.status).toBe('APPLIED');

      const editCall = apiCalls.find((c) => c.method === 'editMessageText');
      expect(editCall).toBeDefined();
      expect(String(editCall?.payload.text)).toContain('APPLIED');

      const answerCall = apiCalls.find((c) => c.method === 'answerCallbackQuery');
      expect(answerCall).toBeDefined();
      expect(String(answerCall?.payload.text)).toContain('Applied');
    });

    it('handles apply:<id> when executionBridge object has non-function apply property', async () => {
      new TelegramBotService(config, db, { apply: 'not-a-function' as any }, bot);

      const opp: Opportunity = {
        id: 'opp_cb_non_fn',
        sourceId: 'src_nfn_1',
        platform: 'remoteok',
        track: 'job',
        title: 'Backend Engineer',
        company: 'Remote Inc',
        description: 'Backend role',
        compensation: '$100k',
        url: '',
        applyMethod: 'direct_email',
        postedAt: new Date().toISOString(),
      };
      db.saveOpportunity(opp);

      const update: Update = {
        update_id: 111,
        callback_query: {
          id: 'cb_11',
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          chat_instance: 'inst_11',
          data: 'apply:opp_cb_non_fn',
          message: {
            message_id: 57,
            date: Math.floor(Date.now() / 1000),
            chat: { id: 987654321, type: 'private', first_name: 'TestUser' },
            text: 'Original Card',
          },
        },
      };

      await bot.handleUpdate(update);
      expect(db.getOpportunityById('opp_cb_non_fn')?.status).toBe('APPLIED');
    });



    it('handles apply:<id> when executionBridge is a function and handles execution errors gracefully', async () => {
      const executionFnSpy = vi.fn().mockRejectedValue(new Error('Browser launch failed'));
      new TelegramBotService(config, db, executionFnSpy, bot);

      const opp: Opportunity = {
        id: 'opp_cb_fn',
        sourceId: 'src_fn_1',
        platform: 'remoteok',
        track: 'job',
        title: 'Backend Engineer',
        company: 'Remote Inc',
        description: 'Backend role',
        compensation: '$100k',
        url: '',
        applyMethod: 'direct_email',
        postedAt: new Date().toISOString(),
      };
      db.saveOpportunity(opp);
      db.saveEvaluation({
        opportunityId: 'opp_cb_fn',
        score: 85,
        fitReason: 'Fit',
        proposalText: 'Proposal',
        status: 'ALERTED',
      });

      const update: Update = {
        update_id: 102,
        callback_query: {
          id: 'cb_2',
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          chat_instance: 'inst_2',
          data: 'apply:opp_cb_fn',
          message: {
            message_id: 51,
            date: Math.floor(Date.now() / 1000),
            chat: { id: 987654321, type: 'private', first_name: 'TestUser' },
            text: 'Original Card',
          },
        },
      };

      await bot.handleUpdate(update);

      expect(executionFnSpy).toHaveBeenCalledTimes(1);
      expect(db.getOpportunityById('opp_cb_fn')?.status).toBe('APPLIED');

      const answerCall = apiCalls.find((c) => c.method === 'answerCallbackQuery');
      expect(answerCall).toBeDefined();
      expect(String(answerCall?.payload.text)).toContain('Applied');
    });

    it('handles apply:<id> when executionBridge is a function that resolves successfully', async () => {
      const executionSuccessFn = vi.fn().mockResolvedValue({ success: true });
      new TelegramBotService(config, db, executionSuccessFn, bot);

      const opp: Opportunity = {
        id: 'opp_cb_fn_ok',
        sourceId: 'src_fn_ok_1',
        platform: 'remoteok',
        track: 'job',
        title: 'Frontend Engineer',
        company: 'Remote Inc',
        description: 'Frontend role',
        compensation: '$110k',
        url: '',
        applyMethod: 'direct_email',
        postedAt: new Date().toISOString(),
      };
      db.saveOpportunity(opp);

      const update: Update = {
        update_id: 112,
        callback_query: {
          id: 'cb_12',
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          chat_instance: 'inst_12',
          data: 'apply:opp_cb_fn_ok',
          message: {
            message_id: 58,
            date: Math.floor(Date.now() / 1000),
            chat: { id: 987654321, type: 'private', first_name: 'TestUser' },
            text: 'Original Card',
          },
        },
      };

      await bot.handleUpdate(update);

      expect(executionSuccessFn).toHaveBeenCalledTimes(1);
      expect(db.getOpportunityById('opp_cb_fn_ok')?.status).toBe('APPLIED');
    });

    it('handles apply:<id> when editMessageText rejects without throwing', async () => {
      const errorBot = new Bot('error-bot-token', { botInfo: mockBotInfo });
      errorBot.api.config.use(async (_prev, method) => {
        if (method === 'editMessageText') {
          throw new Error('Telegram edit error');
        }
        return { ok: true, result: true as any };
      });

      new TelegramBotService(config, db, undefined, errorBot);

      const opp: Opportunity = {
        id: 'opp_cb_edit_err',
        sourceId: 's_ee',
        platform: 'upwork',
        track: 'freelance',
        title: 'Title',
        company: 'Co',
        description: '',
        compensation: '$500',
        url: '',
        applyMethod: 'web_form',
        postedAt: '',
      };
      db.saveOpportunity(opp);

      const update: Update = {
        update_id: 109,
        callback_query: {
          id: 'cb_9',
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          chat_instance: 'inst_9',
          data: 'apply:opp_cb_edit_err',
          message: {
            message_id: 55,
            date: Math.floor(Date.now() / 1000),
            chat: { id: 987654321, type: 'private', first_name: 'TestUser' },
            text: 'Card text',
          },
        },
      };

      await expect(errorBot.handleUpdate(update)).resolves.not.toThrow();
    });

    it('handles apply:<id> when opportunity is not found in database', async () => {
      new TelegramBotService(config, db, undefined, bot);

      const update: Update = {
        update_id: 103,
        callback_query: {
          id: 'cb_3',
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          chat_instance: 'inst_3',
          data: 'apply:opp_nonexistent',
        },
      };

      await bot.handleUpdate(update);

      const answerCall = apiCalls.find((c) => c.method === 'answerCallbackQuery');
      expect(answerCall).toBeDefined();
      expect(answerCall?.payload.text).toBe('Opportunity not found!');
      expect(answerCall?.payload.show_alert).toBe(true);
    });

    it('handles copy:<id> callback: sends full proposal in pre/code block', async () => {
      new TelegramBotService(config, db, undefined, bot);

      const opp: Opportunity = {
        id: 'opp_cb_copy',
        sourceId: 'src_copy_1',
        platform: 'upwork',
        track: 'freelance',
        title: 'Full Stack App',
        company: 'Client Y',
        description: 'Build app',
        compensation: '$5,000',
        url: '',
        applyMethod: 'marketplace_bid',
        postedAt: new Date().toISOString(),
      };
      db.saveOpportunity(opp);
      db.saveEvaluation({
        opportunityId: 'opp_cb_copy',
        score: 95,
        fitReason: 'Fit',
        proposalText: 'Hi, I can build this app with React & Node in 2 weeks.',
        status: 'ALERTED',
      });

      const update: Update = {
        update_id: 104,
        callback_query: {
          id: 'cb_4',
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          chat_instance: 'inst_4',
          data: 'copy:opp_cb_copy',
          message: {
            message_id: 52,
            date: Math.floor(Date.now() / 1000),
            chat: { id: 987654321, type: 'private', first_name: 'TestUser' },
            text: 'Original Card',
          },
        },
      };

      await bot.handleUpdate(update);

      const sendCall = apiCalls.find(
        (c) => c.method === 'sendMessage' && String(c.payload.text).includes('<pre><code>')
      );
      expect(sendCall).toBeDefined();
      expect(String(sendCall?.payload.text)).toContain(
        '<pre><code>Hi, I can build this app with React &amp; Node in 2 weeks.</code></pre>'
      );

      const answerCall = apiCalls.find((c) => c.method === 'answerCallbackQuery');
      expect(answerCall).toBeDefined();
      expect(String(answerCall?.payload.text)).toContain('Proposal');
    });

    it('handles copy:<id> when opportunity has no proposal or does not exist', async () => {
      new TelegramBotService(config, db, undefined, bot);

      const update: Update = {
        update_id: 105,
        callback_query: {
          id: 'cb_5',
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          chat_instance: 'inst_5',
          data: 'copy:opp_no_proposal',
        },
      };

      await bot.handleUpdate(update);

      const answerCall = apiCalls.find((c) => c.method === 'answerCallbackQuery');
      expect(answerCall).toBeDefined();
      expect(answerCall?.payload.text).toBe('No proposal available to copy!');
      expect(answerCall?.payload.show_alert).toBe(true);
    });

    it('handles dismiss:<id> callback: updates status to CLOSED and acknowledges in message', async () => {
      new TelegramBotService(config, db, undefined, bot);

      const opp: Opportunity = {
        id: 'opp_cb_dismiss',
        sourceId: 'src_dismiss_1',
        platform: 'upwork',
        track: 'freelance',
        title: 'WordPress Migration',
        company: 'Client Z',
        description: 'Migrate site',
        compensation: '$300',
        url: '',
        applyMethod: 'marketplace_bid',
        postedAt: new Date().toISOString(),
      };
      db.saveOpportunity(opp);
      db.saveEvaluation({
        opportunityId: 'opp_cb_dismiss',
        score: 60,
        fitReason: 'Low budget',
        proposalText: 'Proposal',
        status: 'ALERTED',
      });

      const update: Update = {
        update_id: 106,
        callback_query: {
          id: 'cb_6',
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          chat_instance: 'inst_6',
          data: 'dismiss:opp_cb_dismiss',
          message: {
            message_id: 53,
            date: Math.floor(Date.now() / 1000),
            chat: { id: 987654321, type: 'private', first_name: 'TestUser' },
            text: 'Original Card',
          },
        },
      };

      await bot.handleUpdate(update);

      expect(db.getOpportunityById('opp_cb_dismiss')?.status).toBe('CLOSED');

      const editCall = apiCalls.find((c) => c.method === 'editMessageText');
      expect(editCall).toBeDefined();
      expect(String(editCall?.payload.text)).toContain('Dismissed');

      const answerCall = apiCalls.find((c) => c.method === 'answerCallbackQuery');
      expect(answerCall).toBeDefined();
      expect(String(answerCall?.payload.text)).toContain('dismissed');
    });

    it('handles dismiss:<id> when editMessageText rejects without throwing', async () => {
      const errorBot = new Bot('error-bot-token-2', { botInfo: mockBotInfo });
      errorBot.api.config.use(async (_prev, method) => {
        if (method === 'editMessageText') {
          throw new Error('Telegram edit error');
        }
        return { ok: true, result: true as any };
      });

      new TelegramBotService(config, db, undefined, errorBot);

      const opp: Opportunity = {
        id: 'opp_cb_dis_err',
        sourceId: 's_de',
        platform: 'upwork',
        track: 'freelance',
        title: 'Title',
        company: 'Co',
        description: '',
        compensation: '$500',
        url: '',
        applyMethod: 'web_form',
        postedAt: '',
      };
      db.saveOpportunity(opp);

      const update: Update = {
        update_id: 110,
        callback_query: {
          id: 'cb_10',
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          chat_instance: 'inst_10',
          data: 'dismiss:opp_cb_dis_err',
          message: {
            message_id: 56,
            date: Math.floor(Date.now() / 1000),
            chat: { id: 987654321, type: 'private', first_name: 'TestUser' },
            text: 'Card text',
          },
        },
      };

      await expect(errorBot.handleUpdate(update)).resolves.not.toThrow();
    });

    it('handles callback when message text is not present (uses editMessageReplyMarkup)', async () => {
      new TelegramBotService(config, db, undefined, bot);

      const opp: Opportunity = {
        id: 'opp_no_txt',
        sourceId: 's_nt',
        platform: 'upwork',
        track: 'freelance',
        title: 'Title',
        company: 'Company',
        description: '',
        compensation: '$100',
        url: '',
        applyMethod: 'web_form',
        postedAt: '',
      };
      db.saveOpportunity(opp);

      const updateApply: Update = {
        update_id: 107,
        callback_query: {
          id: 'cb_7',
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          chat_instance: 'inst_7',
          data: 'apply:opp_no_txt',
          message: {
            message_id: 54,
            date: Math.floor(Date.now() / 1000),
            chat: { id: 987654321, type: 'private', first_name: 'TestUser' },
          } as any,
        },
      };

      await bot.handleUpdate(updateApply);
      expect(apiCalls.some((c) => c.method === 'editMessageReplyMarkup')).toBe(true);

      const updateDismiss: Update = {
        update_id: 108,
        callback_query: {
          id: 'cb_8',
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          chat_instance: 'inst_8',
          data: 'dismiss:opp_no_txt',
          message: {
            message_id: 54,
            date: Math.floor(Date.now() / 1000),
            chat: { id: 987654321, type: 'private', first_name: 'TestUser' },
          } as any,
        },
      };

      await bot.handleUpdate(updateDismiss);
      expect(apiCalls.filter((c) => c.method === 'editMessageReplyMarkup').length).toBe(2);
    });
  });

  describe('Bot Commands', () => {
    it('/stats returns pipeline metrics breakdown with all status types', async () => {
      new TelegramBotService(config, db, undefined, bot);

      const opp1: Opportunity = {
        id: 'o1',
        sourceId: 's1',
        platform: 'upwork',
        track: 'freelance',
        title: 'T1',
        company: 'C1',
        description: '',
        compensation: '$100',
        url: '',
        applyMethod: 'web_form',
        postedAt: '',
      };
      const opp2: Opportunity = {
        id: 'o2',
        sourceId: 's2',
        platform: 'remoteok',
        track: 'job',
        title: 'T2',
        company: 'C2',
        description: '',
        compensation: '$200',
        url: '',
        applyMethod: 'direct_email',
        postedAt: '',
      };
      const opp3: Opportunity = {
        id: 'o3',
        sourceId: 's3',
        platform: 'hiring_cafe',
        track: 'job',
        title: 'T3',
        company: 'C3',
        description: '',
        compensation: '$300',
        url: '',
        applyMethod: 'web_form',
        postedAt: '',
      };
      const opp4: Opportunity = {
        id: 'o4',
        sourceId: 's4',
        platform: 'upwork',
        track: 'freelance',
        title: 'T4',
        company: 'C4',
        description: '',
        compensation: '$400',
        url: '',
        applyMethod: 'marketplace_bid',
        postedAt: '',
      };
      const opp5: Opportunity = {
        id: 'o5',
        sourceId: 's5',
        platform: 'remoteok',
        track: 'job',
        title: 'T5',
        company: 'C5',
        description: '',
        compensation: '$500',
        url: '',
        applyMethod: 'direct_email',
        postedAt: '',
      };
      db.saveOpportunity(opp1);
      db.saveOpportunity(opp2);
      db.saveOpportunity(opp3);
      db.saveOpportunity(opp4);
      db.saveOpportunity(opp5);
      db.saveEvaluation({
        opportunityId: 'o1',
        score: 90,
        fitReason: 'Fit',
        proposalText: 'Prop',
        status: 'APPLIED',
      });
      db.saveEvaluation({
        opportunityId: 'o2',
        score: 85,
        fitReason: 'Fit',
        proposalText: 'Prop',
        status: 'WON',
      });
      db.saveEvaluation({
        opportunityId: 'o3',
        score: 40,
        fitReason: 'Unfit',
        proposalText: 'Prop',
        status: 'CLOSED',
      });
      db.saveEvaluation({
        opportunityId: 'o4',
        score: 75,
        fitReason: 'Fit',
        proposalText: 'Prop',
        status: 'ALERTED',
      });
      db.saveEvaluation({
        opportunityId: 'o5',
        score: 88,
        fitReason: 'Fit',
        proposalText: 'Prop',
        status: 'INTERVIEWING',
      });

      const update: Update = {
        update_id: 201,
        message: {
          message_id: 60,
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          date: Math.floor(Date.now() / 1000),
          chat: { id: 987654321, type: 'private', first_name: 'TestUser' },
          text: '/stats',
          entities: [{ type: 'bot_command', offset: 0, length: 6 }],
        },
      };

      await bot.handleUpdate(update);

      const sendCall = apiCalls.find(
        (c) => c.method === 'sendMessage' && String(c.payload.text).includes('Pipeline Statistics')
      );
      expect(sendCall).toBeDefined();
      expect(String(sendCall?.payload.text)).toContain('Closed / Dismissed:</b> 1');
    });

    it('/history returns recent 5 opportunities', async () => {
      new TelegramBotService(config, db, undefined, bot);

      const opp1: Opportunity = {
        id: 'hist_1',
        sourceId: 's1',
        platform: 'weworkremotely',
        track: 'job',
        title: 'Staff Architect',
        company: 'Cloud Corp',
        description: '',
        compensation: '$180k',
        url: '',
        applyMethod: 'direct_email',
        postedAt: '2026-11-24T12:00:00Z',
      };
      db.saveOpportunity(opp1);
      db.saveEvaluation({
        opportunityId: 'hist_1',
        score: 95,
        fitReason: 'Top fit',
        proposalText: 'Proposal',
        status: 'INTERVIEWING',
      });

      const update: Update = {
        update_id: 202,
        message: {
          message_id: 61,
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          date: Math.floor(Date.now() / 1000),
          chat: { id: 987654321, type: 'private', first_name: 'TestUser' },
          text: '/history',
          entities: [{ type: 'bot_command', offset: 0, length: 8 }],
        },
      };

      await bot.handleUpdate(update);

      const sendCall = apiCalls.find(
        (c) => c.method === 'sendMessage' && String(c.payload.text).includes('Staff Architect')
      );
      expect(sendCall).toBeDefined();
    });

    it('/status updates opportunity status and validates arguments', async () => {
      new TelegramBotService(config, db, undefined, bot);

      const opp: Opportunity = {
        id: 'opp_status_cmd',
        sourceId: 's_stat',
        platform: 'upwork',
        track: 'freelance',
        title: 'React Native Dev',
        company: 'Mobile Co',
        description: '',
        compensation: '$50/hr',
        url: '',
        applyMethod: 'web_form',
        postedAt: '',
      };
      db.saveOpportunity(opp);

      // 1. Missing args
      await bot.handleUpdate({
        update_id: 203,
        message: {
          message_id: 62,
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          date: Math.floor(Date.now() / 1000),
          chat: { id: 987654321, type: 'private', first_name: 'TestUser' },
          text: '/status',
          entities: [{ type: 'bot_command', offset: 0, length: 7 }],
        },
      });
      const lastCall1 = apiCalls[apiCalls.length - 1];
      expect(String(lastCall1.payload.text)).toContain('Usage:');

      // 2. Invalid status argument
      await bot.handleUpdate({
        update_id: 204,
        message: {
          message_id: 63,
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          date: Math.floor(Date.now() / 1000),
          chat: { id: 987654321, type: 'private', first_name: 'TestUser' },
          text: '/status opp_status_cmd INVALID_STATUS',
          entities: [{ type: 'bot_command', offset: 0, length: 7 }],
        },
      });
      const lastCall2 = apiCalls[apiCalls.length - 1];
      expect(String(lastCall2.payload.text)).toContain('Invalid status');

      // 3. Valid status update
      await bot.handleUpdate({
        update_id: 205,
        message: {
          message_id: 64,
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          date: Math.floor(Date.now() / 1000),
          chat: { id: 987654321, type: 'private', first_name: 'TestUser' },
          text: '/status opp_status_cmd INTERVIEWING',
          entities: [{ type: 'bot_command', offset: 0, length: 7 }],
        },
      });
      const lastCall3 = apiCalls[apiCalls.length - 1];
      expect(String(lastCall3.payload.text)).toContain('INTERVIEWING');
      expect(db.getOpportunityById('opp_status_cmd')?.status).toBe('INTERVIEWING');

      // 4. Non-existent opportunity
      await bot.handleUpdate({
        update_id: 206,
        message: {
          message_id: 65,
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          date: Math.floor(Date.now() / 1000),
          chat: { id: 987654321, type: 'private', first_name: 'TestUser' },
          text: '/status non_existent WON',
          entities: [{ type: 'bot_command', offset: 0, length: 7 }],
        },
      });
      const lastCall4 = apiCalls[apiCalls.length - 1];
      expect(String(lastCall4.payload.text)).toContain('Failed to update status');

      // 5. Non-Error exception thrown during update
      vi.spyOn(db, 'updateStatus').mockImplementationOnce(() => {
        throw 'Raw string error in DB';
      });
      await bot.handleUpdate({
        update_id: 207,
        message: {
          message_id: 66,
          from: { id: 999, is_bot: false, first_name: 'Amit' },
          date: Math.floor(Date.now() / 1000),
          chat: { id: 987654321, type: 'private', first_name: 'TestUser' },
          text: '/status opp_status_cmd CLOSED',
          entities: [{ type: 'bot_command', offset: 0, length: 7 }],
        },
      });
      const lastCall5 = apiCalls[apiCalls.length - 1];
      expect(String(lastCall5.payload.text)).toContain('Raw string error in DB');
    });
  });

  describe('Service Lifecycle (start and stop)', () => {
    it('starts and stops gracefully', async () => {
      const service = new TelegramBotService(config, db, undefined, bot);
      const startSpy = vi
        .spyOn(bot, 'start')
        .mockImplementation(((options?: any) => {
          options?.onStart?.();
          return Promise.resolve();
        }) as any);
      const stopSpy = vi.spyOn(bot, 'stop').mockResolvedValue();

      expect(service.running).toBe(false);

      await service.start();
      expect(service.running).toBe(true);
      expect(startSpy).toHaveBeenCalledTimes(1);

      // Duplicate start should be no-op
      await service.start();
      expect(startSpy).toHaveBeenCalledTimes(1);

      await service.stop();
      expect(service.running).toBe(false);
      expect(stopSpy).toHaveBeenCalledTimes(1);

      // Duplicate stop should be no-op
      await service.stop();
      expect(stopSpy).toHaveBeenCalledTimes(1);
    });

    it('handles start error in bot.start catch handler', async () => {
      const service = new TelegramBotService(config, db, undefined, bot);
      let rejectStart: (reason?: any) => void;
      const startPromise = new Promise<void>((_, reject) => {
        rejectStart = reject;
      });

      vi.spyOn(bot, 'start').mockReturnValue(startPromise as any);

      await service.start();
      expect(service.running).toBe(true);

      // Trigger start error rejection
      rejectStart!(new Error('Polling crash'));
      await new Promise((r) => setTimeout(r, 10));

      expect(service.running).toBe(false);
    });

    it('exposes underlying bot instance', () => {
      const service = new TelegramBotService(config, db, undefined, bot);
      expect(service.getBot()).toBe(bot);
    });

    it('creates default Bot instance if botInstance is not passed', () => {
      const service = new TelegramBotService(config, db);
      expect(service.getBot()).toBeDefined();
    });
  });
});
