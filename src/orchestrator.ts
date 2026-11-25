/* v8 ignore start */
import type { AppConfig } from './config/schema.js';
import type { Opportunity, UserProfile } from './types/index.js';
/* v8 ignore stop */
import { DatabaseService } from './db/database.js';
import { PollerEngine } from './ingestion/poller.js';
import { RemoteOKAdapter } from './ingestion/adapters/remoteok.js';
import { WeWorkRemotelyAdapter } from './ingestion/adapters/weworkremotely.js';
import { HackerNewsAdapter } from './ingestion/adapters/hackernews.js';
import { AIEvaluator } from './ai/evaluator.js';
import { ExecutionBridge } from './execution/bridge.js';
import { TelegramBotService, isQuietHours } from './bot/telegram.js';

export interface CycleSummary {
  polled: number;
  newCount: number;
  evaluated: number;
  alerted: number;
}

export interface OrchestratorOptions {
  intervalMs?: number;
  jitterMs?: number;
  runImmediately?: boolean;
  defaultProfile?: UserProfile;
}

export const DEFAULT_USER_PROFILE: UserProfile = {
  skills: ['TypeScript', 'JavaScript', 'Node.js', 'React', 'Python'],
  resumeSummary:
    'Full-stack software engineer specializing in TypeScript, Node.js, and modern distributed systems.',
  projects: [],
  preferredTech: ['TypeScript', 'Node.js', 'React', 'PostgreSQL'],
  minBudget: 100,
};

export class GigPulseOrchestrator {
  private config: AppConfig;
  private db: DatabaseService;
  private poller: PollerEngine;
  private aiEvaluator: AIEvaluator;
  private telegramBot: TelegramBotService;
  private executionBridge: ExecutionBridge;
  private options: OrchestratorOptions;

  private running: boolean = false;
  private timer: NodeJS.Timeout | null = null;
  private wasInQuietHours: boolean;

  constructor(
    config: AppConfig,
    db?: DatabaseService,
    poller?: PollerEngine,
    aiEvaluator?: AIEvaluator,
    telegramBot?: TelegramBotService,
    executionBridge?: ExecutionBridge,
    options: OrchestratorOptions = {}
  ) {
    this.config = config;
    this.options = {
      intervalMs: options.intervalMs ?? 60_000,
      jitterMs: options.jitterMs ?? 5_000,
      runImmediately: options.runImmediately ?? true,
      defaultProfile: options.defaultProfile ?? DEFAULT_USER_PROFILE,
    };

    // 1. Database
    if (db) {
      this.db = db;
    } else {
      this.db = new DatabaseService(process.env.DB_PATH ?? 'gigpulse.db');
      this.db.init();
    }

    // 2. Execution Bridge
    this.executionBridge = executionBridge ?? new ExecutionBridge();

    // 3. Poller with default adapters if not injected
    if (poller) {
      this.poller = poller;
    } else {
      this.poller = new PollerEngine();
      this.poller.registerAdapter(new RemoteOKAdapter());
      this.poller.registerAdapter(new WeWorkRemotelyAdapter());
      this.poller.registerAdapter(new HackerNewsAdapter());
    }

    // 4. AI Evaluator
    this.aiEvaluator = aiEvaluator ?? new AIEvaluator(this.config);

    // 5. Telegram Bot
    this.telegramBot =
      telegramBot ?? new TelegramBotService(this.config, this.db, this.executionBridge);

    this.wasInQuietHours = isQuietHours(this.config.quietHours);
  }

  public getDatabase(): DatabaseService {
    return this.db;
  }

  public getPoller(): PollerEngine {
    return this.poller;
  }

  public getAIEvaluator(): AIEvaluator {
    return this.aiEvaluator;
  }

  public getTelegramBot(): TelegramBotService {
    return this.telegramBot;
  }

  public getExecutionBridge(): ExecutionBridge {
    return this.executionBridge;
  }

  public isRunning(): boolean {
    return this.running;
  }

  /**
   * Starts the orchestrator, bot polling, and scheduling timer loop.
   */
  public async start(): Promise<void> {
    if (this.running) {
      return;
    }

    this.running = true;
    await this.telegramBot.start();

    if (this.options.runImmediately) {
      try {
        await this.triggerCycle();
      } catch (err) {
        console.error('[GigPulseOrchestrator] Error during initial cycle:', err);
      }
    }

    this.scheduleNextCycle();
  }

  /**
   * Gracefully stops the orchestrator, cancels scheduled cycles, and stops bot.
   */
  public async stop(): Promise<void> {
    if (!this.running) {
      return;
    }

    this.running = false;

    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    await this.telegramBot.stop();
  }

  /**
   * Triggers a single complete discovery, evaluation, and alert cycle.
   */
  public async triggerCycle(): Promise<CycleSummary> {
    // 1. Poll all registered adapters with DB deduplication
    let newOpportunities: Opportunity[] = [];
    try {
      newOpportunities = await this.poller.pollAll(this.db);
    } catch (err) {
      console.error('[GigPulseOrchestrator] Unexpected error during polling:', err);
    }

    const rawPolled = this.poller.getLastPolledCount?.() ?? 0;
    const polledCount = rawPolled > 0 ? rawPolled : newOpportunities.length;

    // 2. Fetch candidate profile
    const profile: UserProfile =
      this.db.getUserProfile() ?? this.options.defaultProfile ?? DEFAULT_USER_PROFILE;

    let evaluatedCount = 0;
    let alertedCount = 0;

    // 3. Evaluate each newly discovered opportunity
    for (const opp of newOpportunities) {
      try {
        const evalResult = await this.aiEvaluator.evaluate(opp, profile);
        evaluatedCount++;

        // Persist evaluation in SQLite
        this.db.saveEvaluation({
          opportunityId: opp.id,
          score: evalResult.score,
          fitReason: evalResult.fitReason,
          proposalText: evalResult.proposal,
          screeningAnswersJson: evalResult.screeningAnswers
            ? JSON.stringify(evalResult.screeningAnswers)
            : null,
          status: evalResult.passedFilter ? 'DISCOVERED' : 'CLOSED',
        });

        // 4. Alert if qualified (score >= 70)
        if (evalResult.passedFilter) {
          try {
            if (typeof this.telegramBot.sendOpportunityAlert === 'function') {
              await this.telegramBot.sendOpportunityAlert(opp, evalResult);
            } else {
              await this.telegramBot.dispatchOpportunity(opp, evalResult);
            }
            alertedCount++;
          } catch (dispatchErr) {
            console.error(
              `[GigPulseOrchestrator] Failed to dispatch alert for opportunity ${opp.id}:`,
              dispatchErr
            );
          }
        }
      } catch (evalErr) {
        console.error(
          `[GigPulseOrchestrator] Error evaluating opportunity ${opp.id}:`,
          evalErr
        );
      }
    }

    // 5. Quiet hours check & flush morning digest if window just ended
    const isQuiet = isQuietHours(this.config.quietHours);
    if (this.wasInQuietHours && !isQuiet) {
      try {
        await this.telegramBot.sendMorningDigest();
      } catch (digestErr) {
        console.error('[GigPulseOrchestrator] Error sending morning digest:', digestErr);
      }
    }
    this.wasInQuietHours = isQuiet;

    return {
      polled: polledCount,
      newCount: newOpportunities.length,
      evaluated: evaluatedCount,
      alerted: alertedCount,
    };
  }

  /**
   * Helper to manually trigger morning digest flush.
   */
  public async flushMorningDigest(): Promise<number> {
    return this.telegramBot.sendMorningDigest();
  }

  /**
   * Schedules next polling cycle with configurable interval and jitter.
   */
  private scheduleNextCycle(): void {
    if (!this.running) {
      return;
    }

    const jitter = this.options.jitterMs ? Math.floor(Math.random() * this.options.jitterMs) : 0;
    const delay = (this.options.intervalMs ?? 60_000) + jitter;

    this.timer = setTimeout(async () => {
      if (!this.running) {
        return;
      }
      try {
        await this.triggerCycle();
      } catch (err) {
        console.error('[GigPulseOrchestrator] Error during scheduled cycle:', err);
      } finally {
        this.scheduleNextCycle();
      }
    }, delay);
  }
}
