import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import * as BotIndex from '../src/bot/index.js';
import * as ExecutionIndex from '../src/execution/index.js';
import {
  GigPulseOrchestrator,
  DEFAULT_USER_PROFILE,
  type CycleSummary,
} from '../src/orchestrator.js';
import { main } from '../src/index.js';
import { DatabaseService } from '../src/db/database.js';
import { PollerEngine } from '../src/ingestion/poller.js';
import { SourceAdapter } from '../src/ingestion/adapter.js';
import { RemoteOKAdapter } from '../src/ingestion/adapters/remoteok.js';
import { WeWorkRemotelyAdapter } from '../src/ingestion/adapters/weworkremotely.js';
import { HackerNewsAdapter } from '../src/ingestion/adapters/hackernews.js';
import { AIEvaluator } from '../src/ai/evaluator.js';
import { ExecutionBridge } from '../src/execution/bridge.js';
import { TelegramBotService } from '../src/bot/telegram.js';
import type { Opportunity, AppConfig, UserProfile, EvaluationResult } from '../src/types/index.js';
import { escapeCsvField, extractNumericBudget } from '../src/utils/registry.js';
import { loadConfig } from '../src/config/index.js';
import { ConfigSchema } from '../src/config/schema.js';

function createMockConfig(overrides: Partial<AppConfig> = {}): AppConfig {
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
    ...overrides,
  };
}

describe('Task 8: End-to-End Orchestrator, CLI & Full Verification', () => {
  let db: DatabaseService;
  let config: AppConfig;

  beforeEach(() => {
    config = createMockConfig();
    db = new DatabaseService(':memory:');
    db.init();
  });

  afterEach(() => {
    try {
      db.close();
    } catch {
      // ignore if already closed
    }
  });

  describe('GigPulseOrchestrator Initialization & Dependency Wiring', () => {
    it('initializes with default components when dependencies are omitted', () => {
      const orchestrator = new GigPulseOrchestrator(config);

      expect(orchestrator).toBeDefined();
      expect(orchestrator.isRunning()).toBe(false);
      expect(orchestrator.getDatabase()).toBeDefined();
      expect(orchestrator.getPoller()).toBeDefined();
      expect(orchestrator.getAIEvaluator()).toBeDefined();
      expect(orchestrator.getTelegramBot()).toBeDefined();
      expect(orchestrator.getExecutionBridge()).toBeDefined();

      const registered = orchestrator.getPoller().getRegisteredAdapters();
      expect(registered.length).toBe(3);
      expect(registered.some((a) => a instanceof RemoteOKAdapter)).toBe(true);
      expect(registered.some((a) => a instanceof WeWorkRemotelyAdapter)).toBe(true);
      expect(registered.some((a) => a instanceof HackerNewsAdapter)).toBe(true);
    });

    it('accepts explicitly injected dependencies', () => {
      const poller = new PollerEngine();
      const ai = new AIEvaluator(config);
      const bridge = new ExecutionBridge();
      const bot = new TelegramBotService(config, db, bridge);

      const orchestrator = new GigPulseOrchestrator(
        config,
        db,
        poller,
        ai,
        bot,
        bridge,
        { intervalMs: 30_000, jitterMs: 1_000 }
      );

      expect(orchestrator.getDatabase()).toBe(db);
      expect(orchestrator.getPoller()).toBe(poller);
      expect(orchestrator.getAIEvaluator()).toBe(ai);
      expect(orchestrator.getTelegramBot()).toBe(bot);
      expect(orchestrator.getExecutionBridge()).toBe(bridge);
    });
  });

  describe('End-to-End Pipeline Execution (triggerCycle)', () => {
    it('executes full pipeline: poll -> deduplicate -> evaluate -> alert qualified -> filter scam', async () => {
      const poller = new PollerEngine();

      const oppHighMatch: Opportunity = {
        id: 'opp-1',
        sourceId: 'src-1',
        platform: 'RemoteOK',
        track: 'job',
        title: 'Senior TypeScript Architect',
        company: 'Stripe',
        description: 'Build core payments architecture in TypeScript and Node.',
        compensation: '$160,000 - $190,000',
        url: 'https://remoteok.com/job/src-1',
        applyMethod: 'direct_email',
        postedAt: new Date(),
        metadata: { email: 'jobs@stripe.com' },
      };

      const oppScam: Opportunity = {
        id: 'opp-2',
        sourceId: 'src-2',
        platform: 'WeWorkRemotely',
        track: 'freelance',
        title: 'Crypto Telegram Assistant - 100% Guaranteed Profit',
        company: 'Anonymous Web3',
        description: 'Deposit funds to unlock your crypto tasks today.',
        compensation: '$50 fixed',
        url: 'https://weworkremotely.com/job/src-2',
        applyMethod: 'web_form',
        postedAt: new Date(),
      };

      const mockAdapter: SourceAdapter = {
        name: 'MockAdapter',
        track: 'job',
        poll: vi.fn().mockResolvedValue([oppHighMatch, oppScam]),
      };
      poller.registerAdapter(mockAdapter);

      const mockAiEvaluator = {
        evaluate: vi.fn().mockImplementation(async (opp: Opportunity) => {
          if (opp.id === 'opp-1') {
            return {
              score: 92,
              fitReason: 'Exceptional match for TypeScript backend architecture.',
              proposal: 'Dear Stripe team, I have 8+ years with TypeScript and high-throughput APIs.',
              screeningAnswers: { q1: '5 years' },
              passedFilter: true,
            };
          }
          return {
            score: 15,
            fitReason: 'High risk scam pattern detected.',
            proposal: '',
            passedFilter: false,
          };
        }),
      } as unknown as AIEvaluator;

      const mockTelegramBot = {
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
        sendOpportunityAlert: vi.fn().mockResolvedValue('SENT'),
        sendMorningDigest: vi.fn().mockResolvedValue(0),
      } as unknown as TelegramBotService;

      const executionBridge = new ExecutionBridge();

      const orchestrator = new GigPulseOrchestrator(
        config,
        db,
        poller,
        mockAiEvaluator,
        mockTelegramBot,
        executionBridge
      );

      const summary = await orchestrator.triggerCycle();

      expect(summary).toEqual<CycleSummary>({
        polled: 2,
        newCount: 2,
        evaluated: 2,
        alerted: 1,
      });

      expect(mockTelegramBot.sendOpportunityAlert).toHaveBeenCalledTimes(1);
      expect(mockTelegramBot.sendOpportunityAlert).toHaveBeenCalledWith(
        oppHighMatch,
        expect.objectContaining({ score: 92, passedFilter: true })
      );

      // Verify DB persistence
      const savedOpp1 = db.getOpportunityById('opp-1');
      expect(savedOpp1).toBeDefined();
      expect(savedOpp1?.score).toBe(92);
      expect(savedOpp1?.fitReason).toContain('Exceptional match');
      expect(savedOpp1?.status).toBe('DISCOVERED');

      const savedOpp2 = db.getOpportunityById('opp-2');
      expect(savedOpp2).toBeDefined();
      expect(savedOpp2?.score).toBe(15);
      expect(savedOpp2?.status).toBe('CLOSED');

      // Second cycle: deduplication should filter out seen opportunities
      const secondSummary = await orchestrator.triggerCycle();
      expect(secondSummary).toEqual<CycleSummary>({
        polled: 2,
        newCount: 0,
        evaluated: 0,
        alerted: 0,
      });
      expect(mockTelegramBot.sendOpportunityAlert).toHaveBeenCalledTimes(1);
    });

    it('uses stored user profile from database if present', async () => {
      const poller = new PollerEngine();
      const customProfile: UserProfile = {
        skills: ['Rust', 'Solana', 'Wasm'],
        resumeSummary: 'Principal Rust systems engineer',
        projects: [],
        preferredTech: ['Rust'],
        minBudget: 500,
      };
      db.saveUserProfile(customProfile);

      const opp: Opportunity = {
        id: 'opp-rust',
        sourceId: 'src-rust',
        platform: 'RemoteOK',
        track: 'job',
        title: 'Rust Core Dev',
        company: 'Solana Labs',
        description: 'Build fast validators in Rust.',
        compensation: '$200,000',
        url: 'https://example.com/rust',
        applyMethod: 'direct_email',
        postedAt: new Date(),
      };

      poller.registerAdapter({
        name: 'RustAdapter',
        track: 'job',
        poll: vi.fn().mockResolvedValue([opp]),
      });

      let receivedProfile: UserProfile | undefined;
      const mockAiEvaluator = {
        evaluate: vi.fn().mockImplementation(async (_o: Opportunity, p: UserProfile) => {
          receivedProfile = p;
          return {
            score: 95,
            fitReason: 'Great Rust match',
            proposal: 'I build Rust protocols',
            passedFilter: true,
          };
        }),
      } as unknown as AIEvaluator;

      const mockTelegramBot = {
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
        sendOpportunityAlert: vi.fn().mockResolvedValue('SENT'),
        sendMorningDigest: vi.fn().mockResolvedValue(0),
      } as unknown as TelegramBotService;

      const orchestrator = new GigPulseOrchestrator(
        config,
        db,
        poller,
        mockAiEvaluator,
        mockTelegramBot
      );

      await orchestrator.triggerCycle();

      expect(receivedProfile).toBeDefined();
      expect(receivedProfile?.skills).toEqual(['Rust', 'Solana', 'Wasm']);
    });

    it('falls back to default profile when database has no saved profile', async () => {
      const poller = new PollerEngine();
      const opp: Opportunity = {
        id: 'opp-default-profile',
        sourceId: 'src-dp',
        platform: 'RemoteOK',
        track: 'job',
        title: 'Frontend Engineer',
        company: 'Vercel',
        description: 'Next.js developer',
        compensation: '$150,000',
        url: 'https://example.com/nextjs',
        applyMethod: 'web_form',
        postedAt: new Date(),
      };

      poller.registerAdapter({
        name: 'VercelAdapter',
        track: 'job',
        poll: vi.fn().mockResolvedValue([opp]),
      });

      let receivedProfile: UserProfile | undefined;
      const mockAiEvaluator = {
        evaluate: vi.fn().mockImplementation(async (_o: Opportunity, p: UserProfile) => {
          receivedProfile = p;
          return {
            score: 80,
            fitReason: 'Good fit',
            proposal: 'Hi Vercel',
            passedFilter: true,
          };
        }),
      } as unknown as AIEvaluator;

      const mockTelegramBot = {
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
        sendOpportunityAlert: vi.fn().mockResolvedValue('SENT'),
        sendMorningDigest: vi.fn().mockResolvedValue(0),
      } as unknown as TelegramBotService;

      const orchestrator = new GigPulseOrchestrator(
        config,
        db,
        poller,
        mockAiEvaluator,
        mockTelegramBot
      );

      await orchestrator.triggerCycle();

      expect(receivedProfile).toEqual(DEFAULT_USER_PROFILE);
    });

    it('dispatches via dispatchOpportunity when sendOpportunityAlert is absent on bot', async () => {
      const poller = new PollerEngine();
      const opp: Opportunity = {
        id: 'opp-legacy',
        sourceId: 'src-legacy',
        platform: 'RemoteOK',
        track: 'job',
        title: 'Legacy Bot Test',
        company: 'Acme',
        description: 'Testing legacy dispatch method.',
        compensation: '$120,000',
        url: 'https://example.com/legacy',
        applyMethod: 'web_form',
        postedAt: new Date(),
      };

      poller.registerAdapter({
        name: 'LegacyAdapter',
        track: 'job',
        poll: vi.fn().mockResolvedValue([opp]),
      });

      const mockAiEvaluator = {
        evaluate: vi.fn().mockResolvedValue({
          score: 88,
          fitReason: 'Qualified',
          proposal: 'Proposal text',
          passedFilter: true,
        }),
      } as unknown as AIEvaluator;

      const mockTelegramBot = {
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
        dispatchOpportunity: vi.fn().mockResolvedValue('SENT'),
        sendMorningDigest: vi.fn().mockResolvedValue(0),
      } as unknown as TelegramBotService;

      const orchestrator = new GigPulseOrchestrator(
        config,
        db,
        poller,
        mockAiEvaluator,
        mockTelegramBot
      );

      const summary = await orchestrator.triggerCycle();
      expect(summary.alerted).toBe(1);
      expect(mockTelegramBot.dispatchOpportunity).toHaveBeenCalledTimes(1);
    });
  });

  describe('Error Isolation & Fault Tolerance', () => {
    it('handles failing poller adapter without crashing cycle', async () => {
      const poller = new PollerEngine();
      const failingAdapter: SourceAdapter = {
        name: 'FailingAdapter',
        track: 'job',
        poll: vi.fn().mockRejectedValue(new Error('Network offline 503')),
      };
      const succeedingAdapter: SourceAdapter = {
        name: 'SucceedingAdapter',
        track: 'freelance',
        poll: vi.fn().mockResolvedValue([
          {
            id: 'opp-ok',
            sourceId: 'src-ok',
            platform: 'SucceedingAdapter',
            track: 'freelance',
            title: 'Node.js Developer',
            company: 'Tech Corp',
            description: 'Fast Node backend',
            compensation: '$90/hr',
            url: 'https://example.com/ok',
            applyMethod: 'direct_email',
            postedAt: new Date(),
          },
        ]),
      };

      poller.registerAdapter(failingAdapter);
      poller.registerAdapter(succeedingAdapter);

      const mockAi = {
        evaluate: vi.fn().mockResolvedValue({
          score: 85,
          fitReason: 'Strong fit',
          proposal: 'Hello',
          passedFilter: true,
        }),
      } as unknown as AIEvaluator;

      const mockBot = {
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
        sendOpportunityAlert: vi.fn().mockResolvedValue('SENT'),
        sendMorningDigest: vi.fn().mockResolvedValue(0),
      } as unknown as TelegramBotService;

      const orchestrator = new GigPulseOrchestrator(config, db, poller, mockAi, mockBot);
      const summary = await orchestrator.triggerCycle();

      expect(summary.newCount).toBe(1);
      expect(summary.evaluated).toBe(1);
      expect(summary.alerted).toBe(1);
    });

    it('isolates AI evaluation failure for a single opportunity and continues cycle', async () => {
      const poller = new PollerEngine();
      const oppFail: Opportunity = {
        id: 'opp-fail',
        sourceId: 'src-fail',
        platform: 'Test',
        track: 'job',
        title: 'Broken Payload',
        company: 'Error Inc',
        description: 'Causes AI crash',
        compensation: '$100k',
        url: 'https://example.com/fail',
        applyMethod: 'direct_email',
        postedAt: new Date(),
      };

      const oppPass: Opportunity = {
        id: 'opp-pass',
        sourceId: 'src-pass',
        platform: 'Test',
        track: 'job',
        title: 'Working Payload',
        company: 'Good Inc',
        description: 'Succeeds',
        compensation: '$120k',
        url: 'https://example.com/pass',
        applyMethod: 'direct_email',
        postedAt: new Date(),
      };

      poller.registerAdapter({
        name: 'TestAdapter',
        track: 'job',
        poll: vi.fn().mockResolvedValue([oppFail, oppPass]),
      });

      const mockAi = {
        evaluate: vi.fn().mockImplementation(async (opp: Opportunity) => {
          if (opp.id === 'opp-fail') {
            throw new Error('LLM timeout or JSON parse error');
          }
          return {
            score: 80,
            fitReason: 'Passed',
            proposal: 'Hi',
            passedFilter: true,
          };
        }),
      } as unknown as AIEvaluator;

      const mockBot = {
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
        sendOpportunityAlert: vi.fn().mockResolvedValue('SENT'),
        sendMorningDigest: vi.fn().mockResolvedValue(0),
      } as unknown as TelegramBotService;

      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const orchestrator = new GigPulseOrchestrator(config, db, poller, mockAi, mockBot);
      const summary = await orchestrator.triggerCycle();

      expect(summary.newCount).toBe(2);
      expect(summary.evaluated).toBe(1);
      expect(summary.alerted).toBe(1);
      expect(consoleErrorSpy).toHaveBeenCalled();
      consoleErrorSpy.mockRestore();
    });

    it('isolates Telegram dispatch error and leaves evaluation persisted', async () => {
      const poller = new PollerEngine();
      const opp: Opportunity = {
        id: 'opp-tg-fail',
        sourceId: 'src-tg-fail',
        platform: 'Test',
        track: 'job',
        title: 'Telegram Error Test',
        company: 'Acme',
        description: 'Valid opp',
        compensation: '$130k',
        url: 'https://example.com/tg-fail',
        applyMethod: 'direct_email',
        postedAt: new Date(),
      };

      poller.registerAdapter({
        name: 'TgTest',
        track: 'job',
        poll: vi.fn().mockResolvedValue([opp]),
      });

      const mockAi = {
        evaluate: vi.fn().mockResolvedValue({
          score: 89,
          fitReason: 'Excellent',
          proposal: 'Proposal',
          passedFilter: true,
        }),
      } as unknown as AIEvaluator;

      const mockBot = {
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
        sendOpportunityAlert: vi.fn().mockRejectedValue(new Error('Telegram 429 Too Many Requests')),
        sendMorningDigest: vi.fn().mockResolvedValue(0),
      } as unknown as TelegramBotService;

      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const orchestrator = new GigPulseOrchestrator(config, db, poller, mockAi, mockBot);
      const summary = await orchestrator.triggerCycle();

      expect(summary.evaluated).toBe(1);
      expect(summary.alerted).toBe(0);

      // Evaluation is persisted despite dispatch failure
      const saved = db.getOpportunityById('opp-tg-fail');
      expect(saved?.score).toBe(89);

      consoleErrorSpy.mockRestore();
    });

    it('handles poller.pollAll throwing an unexpected error gracefully', async () => {
      const poller = {
        pollAll: vi.fn().mockRejectedValue(new Error('Fatal Poller Crash')),
        getLastPolledCount: vi.fn().mockReturnValue(0),
        registerAdapter: vi.fn(),
        getRegisteredAdapters: vi.fn().mockReturnValue([]),
      } as unknown as PollerEngine;

      const mockAi = {
        evaluate: vi.fn(),
      } as unknown as AIEvaluator;

      const mockBot = {
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
        sendOpportunityAlert: vi.fn(),
        sendMorningDigest: vi.fn().mockResolvedValue(0),
      } as unknown as TelegramBotService;

      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const orchestrator = new GigPulseOrchestrator(config, db, poller, mockAi, mockBot);
      const summary = await orchestrator.triggerCycle();

      expect(summary).toEqual<CycleSummary>({
        polled: 0,
        newCount: 0,
        evaluated: 0,
        alerted: 0,
      });
      expect(consoleErrorSpy).toHaveBeenCalled();
      consoleErrorSpy.mockRestore();
    });
  });

  describe('Quiet Hours & Morning Digest Flushes', () => {
    it('holds qualified alerts during quiet hours and flushes morning digest when quiet hours end', async () => {
      const quietConfig = createMockConfig({
        quietHours: {
          enabled: true,
          start: '00:00',
          end: '23:59', // Active quiet hours
        },
      });

      const poller = new PollerEngine();
      const oppHeld: Opportunity = {
        id: 'opp-held',
        sourceId: 'src-held',
        platform: 'RemoteOK',
        track: 'job',
        title: 'Held Night Job',
        company: 'Night Corp',
        description: 'Job posted during quiet hours',
        compensation: '$100k',
        url: 'https://example.com/held',
        applyMethod: 'direct_email',
        postedAt: new Date(),
      };

      poller.registerAdapter({
        name: 'QuietAdapter',
        track: 'job',
        poll: vi.fn().mockResolvedValue([oppHeld]),
      });

      const mockAi = {
        evaluate: vi.fn().mockResolvedValue({
          score: 82,
          fitReason: 'Qualified during night',
          proposal: 'Night proposal',
          passedFilter: true,
        }),
      } as unknown as AIEvaluator;

      let heldCountInBot = 0;
      const mockBot = {
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
        sendOpportunityAlert: vi.fn().mockImplementation(async () => {
          heldCountInBot++;
          return 'HELD';
        }),
        sendMorningDigest: vi.fn().mockResolvedValue(1),
      } as unknown as TelegramBotService;

      const orchestrator = new GigPulseOrchestrator(quietConfig, db, poller, mockAi, mockBot);

      // Cycle 1: Quiet hours active -> alert is held
      const summary1 = await orchestrator.triggerCycle();
      expect(summary1.alerted).toBe(1);
      expect(heldCountInBot).toBe(1);
      expect(mockBot.sendMorningDigest).not.toHaveBeenCalled();

      // Simulate quiet hours ending: update config
      quietConfig.quietHours.enabled = false;

      // Cycle 2: Quiet hours ended -> triggers sendMorningDigest
      await orchestrator.triggerCycle();
      expect(mockBot.sendMorningDigest).toHaveBeenCalledTimes(1);
    });

    it('isolates error during morning digest flush without crashing cycle', async () => {
      const quietConfig = createMockConfig({
        quietHours: {
          enabled: true,
          start: '00:00',
          end: '23:59',
        },
      });

      const poller = new PollerEngine();
      const mockAi = {
        evaluate: vi.fn(),
      } as unknown as AIEvaluator;

      const mockBot = {
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
        sendOpportunityAlert: vi.fn().mockResolvedValue('SENT'),
        sendMorningDigest: vi.fn().mockRejectedValue(new Error('Digest delivery failed')),
      } as unknown as TelegramBotService;

      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const orchestrator = new GigPulseOrchestrator(quietConfig, db, poller, mockAi, mockBot);
      await orchestrator.triggerCycle();

      // Now end quiet hours
      quietConfig.quietHours.enabled = false;
      await orchestrator.triggerCycle();

      expect(mockBot.sendMorningDigest).toHaveBeenCalled();
      expect(consoleErrorSpy).toHaveBeenCalled();
      consoleErrorSpy.mockRestore();
    });

    it('provides public flushMorningDigest() helper method', async () => {
      const mockBot = {
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
        sendOpportunityAlert: vi.fn().mockResolvedValue('SENT'),
        sendMorningDigest: vi.fn().mockResolvedValue(3),
      } as unknown as TelegramBotService;

      const orchestrator = new GigPulseOrchestrator(config, db, new PollerEngine(), new AIEvaluator(config), mockBot);
      const flushed = await orchestrator.flushMorningDigest();
      expect(flushed).toBe(3);
      expect(mockBot.sendMorningDigest).toHaveBeenCalledTimes(1);
    });
  });

  describe('Lifecycle Management & Timer Loop', () => {
    it('manages start, scheduled intervals, and stop cleanly', async () => {
      vi.useFakeTimers();

      const poller = new PollerEngine();
      const mockAi = {
        evaluate: vi.fn().mockResolvedValue({
          score: 80,
          fitReason: 'Fit',
          proposal: 'Prop',
          passedFilter: true,
        }),
      } as unknown as AIEvaluator;

      const mockBot = {
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
        sendOpportunityAlert: vi.fn().mockResolvedValue('SENT'),
        sendMorningDigest: vi.fn().mockResolvedValue(0),
      } as unknown as TelegramBotService;

      const orchestrator = new GigPulseOrchestrator(
        config,
        db,
        poller,
        mockAi,
        mockBot,
        undefined,
        { intervalMs: 10_000, jitterMs: 0, runImmediately: true }
      );

      const triggerCycleSpy = vi.spyOn(orchestrator, 'triggerCycle');

      expect(orchestrator.isRunning()).toBe(false);

      await orchestrator.start();
      expect(orchestrator.isRunning()).toBe(true);
      expect(mockBot.start).toHaveBeenCalledTimes(1);
      expect(triggerCycleSpy).toHaveBeenCalledTimes(1);

      // Calling start again when already running does nothing
      await orchestrator.start();
      expect(mockBot.start).toHaveBeenCalledTimes(1);

      // Fast-forward interval to trigger next scheduled cycle
      await vi.advanceTimersByTimeAsync(10_000);
      expect(triggerCycleSpy).toHaveBeenCalledTimes(2);

      // Stop orchestrator
      await orchestrator.stop();
      expect(orchestrator.isRunning()).toBe(false);
      expect(mockBot.stop).toHaveBeenCalledTimes(1);

      // Calling stop again when stopped does nothing
      await orchestrator.stop();
      expect(mockBot.stop).toHaveBeenCalledTimes(1);

      // Advancing timer after stop does NOT trigger any further cycles
      await vi.advanceTimersByTimeAsync(20_000);
      expect(triggerCycleSpy).toHaveBeenCalledTimes(2);

      vi.useRealTimers();
    });

    it('respects runImmediately: false on start', async () => {
      vi.useFakeTimers();

      const mockBot = {
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
      } as unknown as TelegramBotService;

      const orchestrator = new GigPulseOrchestrator(
        config,
        db,
        new PollerEngine(),
        new AIEvaluator(config),
        mockBot,
        undefined,
        { intervalMs: 15_000, jitterMs: 500, runImmediately: false }
      );

      const triggerCycleSpy = vi.spyOn(orchestrator, 'triggerCycle').mockResolvedValue({
        polled: 0,
        newCount: 0,
        evaluated: 0,
        alerted: 0,
      });

      await orchestrator.start();
      expect(triggerCycleSpy).not.toHaveBeenCalled();

      // After interval + jitter, first cycle triggers
      await vi.advanceTimersByTimeAsync(16_000);
      expect(triggerCycleSpy).toHaveBeenCalledTimes(1);

      await orchestrator.stop();
      vi.useRealTimers();
    });

    it('catches and logs errors during scheduled cycles without crashing the timer', async () => {
      vi.useFakeTimers();

      const mockBot = {
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
      } as unknown as TelegramBotService;

      const orchestrator = new GigPulseOrchestrator(
        config,
        db,
        new PollerEngine(),
        new AIEvaluator(config),
        mockBot,
        undefined,
        { intervalMs: 5_000, jitterMs: 0, runImmediately: false }
      );

      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      let cycleCount = 0;
      vi.spyOn(orchestrator, 'triggerCycle').mockImplementation(async () => {
        cycleCount++;
        if (cycleCount === 1) {
          throw new Error('Scheduled cycle crash');
        }
        return { polled: 0, newCount: 0, evaluated: 0, alerted: 0 };
      });

      await orchestrator.start();
      // First scheduled cycle fails
      await vi.advanceTimersByTimeAsync(5_000);
      expect(consoleErrorSpy).toHaveBeenCalled();

      // Second scheduled cycle still fires!
      await vi.advanceTimersByTimeAsync(5_000);
      expect(cycleCount).toBe(2);

      await orchestrator.stop();
      consoleErrorSpy.mockRestore();
      vi.useRealTimers();
    });
  });

  describe('CLI Bootstrap & Signal Handling (src/index.ts)', () => {
    let tempDir: string;

    beforeEach(() => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gigpulse-cli-test-'));
    });

    afterEach(() => {
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('boots orchestrator from YAML config and handles SIGINT and SIGTERM gracefully', async () => {
      const configYaml = `
telegram:
  botToken: "123456:CLI_TEST_TOKEN"
  chatId: "12345"
llm:
  provider: "custom"
  baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/"
  apiKey: "cli-api-key"
  model: "gemini-2.0-flash"
quietHours:
  enabled: false
filtering:
  minBudget: 100
`;
      const configPath = path.join(tempDir, 'cli-config.yaml');
      fs.writeFileSync(configPath, configYaml, 'utf-8');

      // Mock bot and poller to avoid actual network requests during CLI tests
      const originalBotStart = TelegramBotService.prototype.start;
      const originalBotStop = TelegramBotService.prototype.stop;
      const originalPollAll = PollerEngine.prototype.pollAll;

      TelegramBotService.prototype.start = vi.fn().mockResolvedValue(undefined);
      TelegramBotService.prototype.stop = vi.fn().mockResolvedValue(undefined);
      PollerEngine.prototype.pollAll = vi.fn().mockResolvedValue([]);

      const { orchestrator, shutdown } = await main(configPath);

      expect(orchestrator).toBeDefined();
      expect(orchestrator.isRunning()).toBe(true);

      // Test graceful shutdown
      await shutdown('SIGINT');
      expect(orchestrator.isRunning()).toBe(false);

      // Redundant shutdown call is a no-op
      await shutdown('SIGTERM');

      TelegramBotService.prototype.start = originalBotStart;
      TelegramBotService.prototype.stop = originalBotStop;
      PollerEngine.prototype.pollAll = originalPollAll;
    });

    it('handles uncaughtException and unhandledRejection handlers without throwing', async () => {
      const configYaml = `
telegram:
  botToken: "123456:CLI_TEST_TOKEN_2"
  chatId: "12345"
llm:
  apiKey: "cli-api-key-2"
`;
      const configPath = path.join(tempDir, 'cli-config-2.yaml');
      fs.writeFileSync(configPath, configYaml, 'utf-8');

      const originalBotStart = TelegramBotService.prototype.start;
      const originalBotStop = TelegramBotService.prototype.stop;
      const originalPollAll = PollerEngine.prototype.pollAll;

      TelegramBotService.prototype.start = vi.fn().mockResolvedValue(undefined);
      TelegramBotService.prototype.stop = vi.fn().mockResolvedValue(undefined);
      PollerEngine.prototype.pollAll = vi.fn().mockResolvedValue([]);

      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const { orchestrator, shutdown } = await main(configPath);

      // Trigger unhandled rejection
      process.emit('unhandledRejection', 'Simulated unhandled rejection' as any, Promise.resolve());
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('[GigPulse] Unhandled Rejection:'),
        'Simulated unhandled rejection'
      );

      // Trigger uncaught exception (should initiate graceful shutdown)
      process.emit('uncaughtException', new Error('Simulated uncaught exception'));
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('[GigPulse] Uncaught Exception:'),
        expect.any(Error)
      );

      await shutdown();
      expect(orchestrator.isRunning()).toBe(false);

      consoleErrorSpy.mockRestore();
      TelegramBotService.prototype.start = originalBotStart;
      TelegramBotService.prototype.stop = originalBotStop;
      PollerEngine.prototype.pollAll = originalPollAll;
    });
  });

  describe('Full Project Coverage Hardening', () => {
    it('covers PollerEngine getLastPolledCount', () => {
      const poller = new PollerEngine();
      expect(poller.getLastPolledCount()).toBe(0);
    });

    it('covers TelegramBotService sendOpportunityAlert alias', async () => {
      const bot = new TelegramBotService(config, db);
      const dispatchSpy = vi.spyOn(bot, 'dispatchOpportunity').mockResolvedValue('SENT');

      const opp: Opportunity = {
        id: 'opp-alias',
        sourceId: 'src-alias',
        platform: 'Test',
        track: 'job',
        title: 'Test Alias',
        company: 'Company',
        description: 'Desc',
        compensation: '$100k',
        url: 'https://example.com',
        applyMethod: 'direct_email',
        postedAt: new Date(),
      };
      const evalRes: EvaluationResult = {
        score: 85,
        fitReason: 'Good',
        proposal: 'Proposal',
        passedFilter: true,
      };

      const res = await bot.sendOpportunityAlert(opp, evalRes);
      expect(res).toBe('SENT');
      expect(dispatchSpy).toHaveBeenCalledWith(opp, evalRes);
    });

    it('covers registry.ts escapeCsvField null and undefined paths', () => {
      expect(escapeCsvField(null)).toBe('');
      expect(escapeCsvField(undefined)).toBe('');
    });

    it('covers registry.ts extractNumericBudget contextual currency patterns', () => {
      // Testing preceding/following indicator branches
      const withRate = extractNumericBudget('Hourly rate is 85 with bonus');
      expect(withRate).toBe(85);

      const withBudgetPreceding = extractNumericBudget('Fixed budget 250 for milestone');
      expect(withBudgetPreceding).toBe(250);

      const withFixedFollowing = extractNumericBudget('Offer is 150 fixed');
      expect(withFixedFollowing).toBe(150);

      const withUsdFollowing = extractNumericBudget('Amount: 300 usd');
      expect(withUsdFollowing).toBe(300);

      const withEurFollowing = extractNumericBudget('Total 400 eur');
      expect(withEurFollowing).toBe(400);

      const withGbpFollowing = extractNumericBudget('Value 500 gbp');
      expect(withGbpFollowing).toBe(500);

      const withHrFollowing = extractNumericBudget('Rate 65/hr');
      expect(withHrFollowing).toBe(65);

      const withYrFollowing = extractNumericBudget('Salary $120,000/yr');
      expect(withYrFollowing).toBe(120000);

      // Branch where preceding/following indicator is absent but isK is true
      const withKOnly = extractNumericBudget('Fixed amount: 100k extra');
      expect(withKOnly).toBe(100000);
    });

    it('covers config/index.ts default fallback path when CONFIG_PATH is unset', () => {
      delete process.env.CONFIG_PATH;
      // Expect it to attempt loading config.yaml and throw since it does not exist
      expect(() => loadConfig()).toThrow(/Configuration file not found/);
    });

    it('covers index re-exports for bot and execution', () => {
      expect(BotIndex).toBeDefined();
      expect(ExecutionIndex).toBeDefined();
    });

    it('covers orchestrator timer guard branches and initial cycle error handling', async () => {
      vi.useFakeTimers();

      const mockBot = {
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
      } as unknown as TelegramBotService;

      const orchestrator = new GigPulseOrchestrator(
        config,
        db,
        new PollerEngine(),
        new AIEvaluator(config),
        mockBot,
        undefined,
        { intervalMs: 2_000, jitterMs: 0, runImmediately: true }
      );

      // 1. Initial cycle error handling on start()
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(orchestrator, 'triggerCycle').mockRejectedValueOnce(new Error('Initial cycle boom'));

      await orchestrator.start();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('[GigPulseOrchestrator] Error during initial cycle:'),
        expect.any(Error)
      );

      // 2. Timer callback branch where this.running is false when timer fires
      (orchestrator as any).running = false;
      await vi.advanceTimersByTimeAsync(2_000);

      // 3. scheduleNextCycle when this.running is false
      (orchestrator as any).scheduleNextCycle();

      await orchestrator.stop();
      consoleErrorSpy.mockRestore();
      vi.useRealTimers();
    });

    it('covers config/index.ts CONFIG_PATH environment variable branch', () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gigpulse-env-config-'));
      const yamlPath = path.join(tempDir, 'env-config.yaml');
      fs.writeFileSync(
        yamlPath,
        `
telegram:
  botToken: "tok"
  chatId: "chat"
llm:
  apiKey: "key"
`,
        'utf-8'
      );

      process.env.CONFIG_PATH = yamlPath;
      const loaded = loadConfig();
      expect(loaded.telegram.botToken).toBe('tok');
      delete process.env.CONFIG_PATH;

      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('covers config/schema.ts normalizeKeys non-object and array handling', () => {
      const schema = ConfigSchema;
      const parsed = schema.parse({
        telegram: {
          bot_token: 'tok',
          chat_id: 'chat',
        },
        llm: {
          api_key: 'key',
        },
        filtering: {
          banned_keywords: ['a', 'b'],
        },
      });
      expect(parsed.filtering.bannedKeywords).toEqual(['a', 'b']);
    });
  });
});
