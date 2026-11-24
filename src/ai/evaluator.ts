/* v8 ignore start */
import OpenAI from 'openai';
import type { AppConfig } from '../config/schema.js';
import type { Opportunity, UserProfile, EvaluationResult, EvaluationResponse } from '../types/index.js';
/* v8 ignore stop */
import { createAIClient } from './client.js';
import { getSystemPrompt, buildUserPrompt } from './prompts.js';
import { extractNumericBudget } from '../utils/registry.js';

export interface EvaluatorOptions {
  retryDelayMs?: number;
  maxRetries?: number;
}

export class AIEvaluator {
  private config: AppConfig;
  private client: OpenAI;
  private retryDelayMs: number;
  private maxRetries: number;

  constructor(config: AppConfig, client?: OpenAI, options?: EvaluatorOptions) {
    this.config = config;
    this.client = client ?? createAIClient(config.llm);
    this.retryDelayMs = options?.retryDelayMs ?? 1000;
    this.maxRetries = options?.maxRetries ?? 3;
  }

  /**
   * Evaluates an opportunity against the candidate profile.
   * Performs fast local rule pre-check first, and if passed, calls the LLM with retry.
   */
  async evaluate(opportunity: Opportunity, profile: UserProfile): Promise<EvaluationResult> {
    // 1. Fast local rule pre-check (banned keywords & minBudget)
    const ruleRejection = this.checkPreFilterRules(opportunity);
    if (ruleRejection) {
      return ruleRejection;
    }

    // 2. Call LLM with exponential backoff on transient errors
    const systemPrompt = getSystemPrompt(opportunity.track);
    const userPrompt = buildUserPrompt(opportunity, profile);

    const completion = await this.callWithRetry(systemPrompt, userPrompt);
    const parsed = this.parseResponse(completion);

    return {
      score: parsed.score,
      fitReason: parsed.fitReason,
      proposal: parsed.proposal,
      screeningAnswers: parsed.screeningAnswers,
      passedFilter: parsed.score >= 70,
    };
  }

  /**
   * Alias for evaluate method to conform to plan interface specification.
   */
  async evaluateOpportunity(opp: Opportunity, profile: UserProfile): Promise<EvaluationResult> {
    return this.evaluate(opp, profile);
  }

  /**
   * Fast rule pre-filter:
   * - Banned keywords check (case-insensitive)
   * - Minimum budget check
   */
  private checkPreFilterRules(opportunity: Opportunity): EvaluationResult | null {
    // A. Banned keywords
    const banned = this.config.filtering.bannedKeywords;
    if (banned && banned.length > 0) {
      const haystack = [opportunity.title, opportunity.description, opportunity.compensation]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      for (const keyword of banned) {
        const trimmed = keyword.trim();
        if (trimmed && haystack.includes(trimmed.toLowerCase())) {
          return {
            score: 0,
            fitReason: `Rejected by keyword/budget rule: Contains banned keyword "${trimmed}"`,
            proposal: '',
            passedFilter: false,
          };
        }
      }
    }

    // B. Minimum budget check
    const minBudget = this.config.filtering.minBudget;
    if (minBudget > 0) {
      const budget = this.extractOpportunityBudget(opportunity);
      if (budget !== null && budget < minBudget) {
        return {
          score: 0,
          fitReason: `Rejected by keyword/budget rule: Budget ($${budget}) is below minimum threshold ($${minBudget})`,
          proposal: '',
          passedFilter: false,
        };
      }
    }

    return null;
  }

  /**
   * Extracts numeric budget from opportunity metadata or compensation string.
   */
  private extractOpportunityBudget(opportunity: Opportunity): number | null {
    if (opportunity.metadata?.budget !== undefined && opportunity.metadata.budget !== null) {
      if (typeof opportunity.metadata.budget === 'number') {
        return opportunity.metadata.budget;
      }
      if (typeof opportunity.metadata.budget === 'string') {
        const parsed = extractNumericBudget(opportunity.metadata.budget);
        if (parsed !== null) return parsed;
      }
    }

    if (opportunity.compensation) {
      return extractNumericBudget(opportunity.compensation);
    }

    return null;
  }

  /**
   * Calls OpenAI chat completions API with exponential backoff on transient errors.
   */
  private async callWithRetry(systemPrompt: string, userPrompt: string): Promise<string> {
    let attempt = 0;

    while (true) {
      try {
        const response = await this.client.chat.completions.create({
          model: this.config.llm.model,
          temperature: this.config.llm.temperature,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        });

        const content = response.choices?.[0]?.message?.content;
        if (!content) {
          throw new Error('Empty completion content returned by AI');
        }

        return content;
      } catch (err: unknown) {
        attempt++;
        const isTransient = this.isTransientError(err);

        if (!isTransient || attempt > this.maxRetries) {
          throw err;
        }

        const delay = this.retryDelayMs * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  /**
   * Determines whether an error is transient (429, 5xx, or network reset).
   */
  private isTransientError(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;

    const error = err as { status?: number; code?: string; message?: string };

    if (error.status === 429) return true;
    if (typeof error.status === 'number' && error.status >= 500 && error.status < 600) return true;
    if (error.code && ['ECONNRESET', 'ETIMEDOUT', 'ECONNREFUSED'].includes(error.code)) return true;
    if (error.message && /rate limit|429|500|502|503|504/i.test(error.message)) return true;

    return false;
  }

  /**
   * Parses JSON completion content into EvaluationResponse.
   */
  private parseResponse(rawContent: string): EvaluationResponse {
    let content = rawContent.trim();
    if (content.startsWith('```')) {
      content = content.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch (err: unknown) {
      throw new Error(`Failed to parse AI response as JSON: ${(err as Error).message}. Raw content: ${rawContent}`);
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Invalid JSON format: expected a non-null object');
    }

    const record = parsed as Record<string, unknown>;

    return {
      score: typeof record.score === 'number' ? Math.max(0, Math.min(100, Math.round(record.score))) : 0,
      fitReason: typeof record.fitReason === 'string' ? record.fitReason : '',
      proposal: typeof record.proposal === 'string' ? record.proposal : '',
      screeningAnswers: record.screeningAnswers && typeof record.screeningAnswers === 'object'
        ? (record.screeningAnswers as Record<string, string>)
        : undefined,
    };
  }
}

export type { EvaluationResult };
