import { describe, it, expect, vi, beforeEach } from 'vitest';
import OpenAI from 'openai';
import { createAIClient } from '../src/ai/client.js';
import {
  getSystemPrompt,
  buildUserPrompt,
  EVALUATION_RESPONSE_SCHEMA,
  EvaluationResponse,
} from '../src/ai/prompts.js';
import { AIEvaluator, EvaluationResult } from '../src/ai/evaluator.js';
import { extractNumericBudget } from '../src/utils/registry.js';
import { AppConfig } from '../src/config/schema.js';
import { Opportunity, UserProfile } from '../src/types/index.js';

describe('AI Qualification, Scam Filter & Contextual Synthesizer (Task 4)', () => {
  const mockConfig: AppConfig = {
    telegram: {
      botToken: '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11',
      chatId: '987654321',
    },
    llm: {
      provider: 'custom',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'test-api-key-123',
      model: 'gpt-4o-mini',
      temperature: 0.3,
    },
    quietHours: {
      enabled: false,
      start: '23:00',
      end: '07:00',
    },
    filtering: {
      minBudget: 100,
      bannedKeywords: ['equity only', 'unpaid test', 'crypto rev-share'],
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

  const sampleProfile: UserProfile = {
    skills: ['TypeScript', 'Node.js', 'React', 'PostgreSQL', 'Docker'],
    resumeSummary: 'Senior Full-Stack Engineer with 8+ years building enterprise SaaS platforms and real-time streaming engines.',
    projects: [
      {
        title: 'GigPulse Engine',
        description: 'Autonomous job and freelance discovery engine with AI qualification.',
        techStack: ['TypeScript', 'Node.js', 'OpenAI', 'SQLite'],
        github: 'https://github.com/example/gigpulse',
        url: 'https://gigpulse.dev',
      },
      {
        title: 'CloudScale Telemetry',
        description: 'Distributed metrics telemetry processing 50k events/sec.',
        techStack: ['Go', 'Kafka', 'React', 'ClickHouse'],
        github: 'https://github.com/example/cloudscale',
      },
    ],
    preferredTech: ['TypeScript', 'Node.js', 'React'],
    minBudget: 100,
    targetCompensation: '$120,000+/yr or $80/hr',
  };

  const sampleFreelanceOpportunity: Opportunity = {
    id: 'opp-freelance-1',
    sourceId: 'src-1',
    platform: 'remoteok',
    track: 'freelance',
    title: 'Senior TypeScript Engineer for Next.js App',
    company: 'Acme SaaS Corp',
    description: 'We need an expert to build a high-performance Next.js dashboard with PostgreSQL and automated CI/CD.',
    compensation: '$5,000 fixed',
    url: 'https://remoteok.com/j/12345',
    applyMethod: 'direct_email',
    postedAt: new Date().toISOString(),
  };

  const sampleJobOpportunity: Opportunity = {
    id: 'opp-job-1',
    sourceId: 'src-2',
    platform: 'weworkremotely',
    track: 'job',
    title: 'Staff Backend Infrastructure Engineer',
    company: 'StreamGlobal',
    description: 'Looking for a Staff Engineer to lead high-throughput microservices architecture and distributed databases.',
    compensation: '$160,000 - $190,000/yr',
    url: 'https://weworkremotely.com/j/67890',
    applyMethod: 'web_form',
    postedAt: new Date().toISOString(),
  };

  describe('src/utils/registry.ts - extractNumericBudget', () => {
    it('extracts single numeric budget with currency symbol', () => {
      expect(extractNumericBudget('$500')).toBe(500);
      expect(extractNumericBudget('$5,000 fixed')).toBe(5000);
      expect(extractNumericBudget('€850')).toBe(850);
      expect(extractNumericBudget('£1,200')).toBe(1200);
      expect(extractNumericBudget('300 USD')).toBe(300);
    });

    it('extracts k-multiplier amounts accurately', () => {
      expect(extractNumericBudget('$120k')).toBe(120000);
      expect(extractNumericBudget('$150K/yr')).toBe(150000);
      expect(extractNumericBudget('Rate is $80k')).toBe(80000);
    });

    it('extracts range upper-bound for budget comparisons', () => {
      expect(extractNumericBudget('$50 - $80')).toBe(80);
      expect(extractNumericBudget('$100k - $140k')).toBe(140000);
      expect(extractNumericBudget('$120,000 - $160,000')).toBe(160000);
    });

    it('returns null for text without explicit numeric amounts', () => {
      expect(extractNumericBudget('')).toBeNull();
      expect(extractNumericBudget('Competitive salary')).toBeNull();
      expect(extractNumericBudget('DOE')).toBeNull();
      expect(extractNumericBudget('Equity compensation only')).toBeNull();
      expect(extractNumericBudget('We need 2 senior engineers')).toBeNull();
    });
  });

  describe('src/ai/client.ts - createAIClient', () => {
    it('creates an OpenAI client with configured baseUrl, apiKey, and headers', () => {
      const client = createAIClient(mockConfig.llm, {
        'X-Custom-Header': 'GigPulse-Test',
      });

      expect(client).toBeInstanceOf(OpenAI);
      expect(client.baseURL).toBe('https://api.openai.com/v1');
      expect(client.apiKey).toBe('test-api-key-123');
    });

    it('creates client with default options if custom headers are omitted', () => {
      const client = createAIClient(mockConfig.llm);
      expect(client).toBeInstanceOf(OpenAI);
      expect(client.apiKey).toBe('test-api-key-123');
    });
  });

  describe('src/ai/prompts.ts', () => {
    it('provides specialized system prompt for freelance track', () => {
      const prompt = getSystemPrompt('freelance');
      expect(prompt).toContain('freelance');
      expect(prompt).toContain('milestone');
      expect(prompt).toContain('pain points');
      expect(prompt).toContain('profile.projects');
      expect(prompt).toContain('JSON');
    });

    it('provides specialized system prompt for job track', () => {
      const prompt = getSystemPrompt('job');
      expect(prompt).toContain('job');
      expect(prompt).toContain('resume');
      expect(prompt).toContain('cover letter');
      expect(prompt).toContain('achievements');
      expect(prompt).toContain('JSON');
    });

    it('builds freelance user prompt citing portfolio projects with URLs', () => {
      const userPrompt = buildUserPrompt(sampleFreelanceOpportunity, sampleProfile);
      expect(userPrompt).toContain(sampleFreelanceOpportunity.title);
      expect(userPrompt).toContain(sampleFreelanceOpportunity.company);
      expect(userPrompt).toContain('GigPulse Engine');
      expect(userPrompt).toContain('https://github.com/example/gigpulse');
      expect(userPrompt).toContain('CloudScale Telemetry');
      expect(userPrompt).toContain('freelance');
    });

    it('builds job user prompt featuring resume summary and candidate skills', () => {
      const userPrompt = buildUserPrompt(sampleJobOpportunity, sampleProfile);
      expect(userPrompt).toContain(sampleJobOpportunity.title);
      expect(userPrompt).toContain(sampleJobOpportunity.company);
      expect(userPrompt).toContain(sampleProfile.resumeSummary);
      expect(userPrompt).toContain('TypeScript');
      expect(userPrompt).toContain('job');
    });

    it('includes screening questions in user prompt if present in metadata', () => {
      const oppWithQuestions: Opportunity = {
        ...sampleFreelanceOpportunity,
        metadata: {
          screeningQuestions: [
            'How many years of Next.js experience do you have?',
            'What is your hourly rate?',
          ],
        },
      };

      const userPrompt = buildUserPrompt(oppWithQuestions, sampleProfile);
      expect(userPrompt).toContain('How many years of Next.js experience do you have?');
      expect(userPrompt).toContain('What is your hourly rate?');
    });

    it('handles portfolio projects without github and profile without target compensation or minBudget', () => {
      const minimalProfile: UserProfile = {
        skills: ['Python'],
        resumeSummary: 'Python developer.',
        preferredTech: ['Python'],
        projects: [
          {
            title: 'Internal Ops CLI',
            description: 'Automated cluster maintenance tool.',
            techStack: ['Python', 'Docker'],
            url: 'https://ops.example.com',
          },
        ],
      };

      const oppWithoutComp: Opportunity = {
        ...sampleFreelanceOpportunity,
        compensation: '',
        metadata: {
          screeningQuestions: ['Valid string question', 99999 as any],
        },
      };

      const userPrompt = buildUserPrompt(oppWithoutComp, minimalProfile);
      expect(userPrompt).toContain('GitHub: N/A');
      expect(userPrompt).toContain('Target Compensation: N/A');
      expect(userPrompt).toContain('Minimum Budget: N/A');
      expect(userPrompt).toContain('Compensation/Budget: Unspecified');
      expect(userPrompt).toContain('Valid string question');
      expect(userPrompt).not.toContain('99999');
    });

    it('builds user prompt gracefully when profile has no projects', () => {
      const profileNoProjects: UserProfile = {
        ...sampleProfile,
        projects: [],
      };
      const userPrompt = buildUserPrompt(sampleFreelanceOpportunity, profileNoProjects);
      expect(userPrompt).toContain('No portfolio projects provided.');
    });

    it('exports valid EVALUATION_RESPONSE_SCHEMA', () => {
      expect(EVALUATION_RESPONSE_SCHEMA).toBeDefined();
      expect(EVALUATION_RESPONSE_SCHEMA.properties).toHaveProperty('score');
      expect(EVALUATION_RESPONSE_SCHEMA.properties).toHaveProperty('fitReason');
      expect(EVALUATION_RESPONSE_SCHEMA.properties).toHaveProperty('proposal');
    });
  });

  describe('src/ai/evaluator.ts - AIEvaluator Rule Pre-Checks', () => {
    let mockOpenAI: any;

    beforeEach(() => {
      mockOpenAI = {
        chat: {
          completions: {
            create: vi.fn(),
          },
        },
      };
    });

    it('immediately rejects opportunities with banned keywords in title without calling LLM', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI);
      const scamOpp: Opportunity = {
        ...sampleFreelanceOpportunity,
        title: 'Full Stack Dev - Equity Only Startup',
      };

      const result = await evaluator.evaluate(scamOpp, sampleProfile);

      expect(result.score).toBe(0);
      expect(result.passedFilter).toBe(false);
      expect(result.proposal).toBe('');
      expect(result.fitReason).toContain('Rejected by keyword/budget rule:');
      expect(result.fitReason).toContain('equity only');
      expect(mockOpenAI.chat.completions.create).not.toHaveBeenCalled();
    });

    it('immediately rejects opportunities with banned keywords in description (case-insensitive)', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI);
      const scamOpp: Opportunity = {
        ...sampleFreelanceOpportunity,
        description: 'Candidate must complete an UNPAID TEST before interview.',
      };

      const result = await evaluator.evaluate(scamOpp, sampleProfile);

      expect(result.score).toBe(0);
      expect(result.passedFilter).toBe(false);
      expect(result.fitReason).toContain('Rejected by keyword/budget rule:');
      expect(result.fitReason).toContain('unpaid test');
      expect(mockOpenAI.chat.completions.create).not.toHaveBeenCalled();
    });

    it('immediately rejects opportunities below minBudget threshold in compensation', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI);
      const lowBudgetOpp: Opportunity = {
        ...sampleFreelanceOpportunity,
        compensation: '$40 fixed',
      };

      const result = await evaluator.evaluate(lowBudgetOpp, sampleProfile);

      expect(result.score).toBe(0);
      expect(result.passedFilter).toBe(false);
      expect(result.fitReason).toContain('Rejected by keyword/budget rule:');
      expect(result.fitReason).toContain('40');
      expect(mockOpenAI.chat.completions.create).not.toHaveBeenCalled();
    });

    it('immediately rejects opportunities below minBudget threshold in metadata.budget', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI);
      const lowBudgetOpp: Opportunity = {
        ...sampleFreelanceOpportunity,
        compensation: '',
        metadata: { budget: 50 },
      };

      const result = await evaluator.evaluate(lowBudgetOpp, sampleProfile);

      expect(result.score).toBe(0);
      expect(result.passedFilter).toBe(false);
      expect(result.fitReason).toContain('Rejected by keyword/budget rule:');
      expect(result.fitReason).toContain('50');
      expect(mockOpenAI.chat.completions.create).not.toHaveBeenCalled();
    });

    it('ignores empty/whitespace banned keywords and handles non-numeric string metadata budget', async () => {
      const configWithWhitespaceKeyword: AppConfig = {
        ...mockConfig,
        filtering: {
          minBudget: 100,
          bannedKeywords: ['   ', 'equity only'],
        },
      };

      const evaluator = new AIEvaluator(configWithWhitespaceKeyword, mockOpenAI, { retryDelayMs: 1 });
      const oppWithUnparseableMetadata: Opportunity = {
        ...sampleFreelanceOpportunity,
        compensation: '$500',
        metadata: { budget: 'negotiable based on experience' },
      };

      mockOpenAI.chat.completions.create.mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify({ score: 84.7, fitReason: 'Match', proposal: 'Text' }) } }],
      });

      const result = await evaluator.evaluate(oppWithUnparseableMetadata, sampleProfile);

      expect(result.score).toBe(85); // Rounds 84.7 to 85
      expect(result.passedFilter).toBe(true);
      expect(mockOpenAI.chat.completions.create).toHaveBeenCalledTimes(1);
    });

    it('immediately rejects opportunities below minBudget threshold in metadata.budget as string', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI);
      const lowBudgetOpp: Opportunity = {
        ...sampleFreelanceOpportunity,
        compensation: '',
        metadata: { budget: '$40 fixed' },
      };

      const result = await evaluator.evaluate(lowBudgetOpp, sampleProfile);

      expect(result.score).toBe(0);
      expect(result.passedFilter).toBe(false);
      expect(result.fitReason).toContain('Rejected by keyword/budget rule:');
      expect(mockOpenAI.chat.completions.create).not.toHaveBeenCalled();
    });

    it('passes rule pre-check when opportunity has no compensation or metadata budget', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 1 });
      const noCompOpp: Opportunity = {
        ...sampleFreelanceOpportunity,
        compensation: '',
        metadata: undefined,
      };

      mockOpenAI.chat.completions.create.mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify({ score: 75, fitReason: 'Match', proposal: 'Hello' }) } }],
      });

      const result = await evaluator.evaluate(noCompOpp, sampleProfile);

      expect(result.passedFilter).toBe(true);
      expect(mockOpenAI.chat.completions.create).toHaveBeenCalledTimes(1);
    });

    it('bypasses pre-check rules when bannedKeywords is empty and minBudget is zero', async () => {
      const zeroBudgetConfig: AppConfig = {
        ...mockConfig,
        filtering: {
          minBudget: 0,
          bannedKeywords: [],
        },
      };

      const evaluator = new AIEvaluator(zeroBudgetConfig, mockOpenAI, { retryDelayMs: 1 });
      const opp: Opportunity = {
        ...sampleFreelanceOpportunity,
        title: 'Work on equity only project',
        compensation: '$0',
      };

      mockOpenAI.chat.completions.create.mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify({ score: 80, fitReason: 'Match', proposal: 'Text' }) } }],
      });

      const result = await evaluator.evaluate(opp, sampleProfile);

      expect(result.score).toBe(80);
      expect(mockOpenAI.chat.completions.create).toHaveBeenCalledTimes(1);
    });

    it('does not reject opportunities when compensation is unstated or above minBudget', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 1 });
      const mockLLMResponse = {
        score: 85,
        fitReason: 'Strong alignment with tech stack',
        proposal: 'I would love to help you build the Next.js app...',
      };

      mockOpenAI.chat.completions.create.mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify(mockLLMResponse) } }],
      });

      const competitiveOpp: Opportunity = {
        ...sampleFreelanceOpportunity,
        compensation: 'Competitive market rate',
      };

      const result = await evaluator.evaluate(competitiveOpp, sampleProfile);

      expect(mockOpenAI.chat.completions.create).toHaveBeenCalledTimes(1);
      expect(result.passedFilter).toBe(true);
      expect(result.score).toBe(85);
    });
  });

  describe('src/ai/evaluator.ts - LLM Evaluation & Tracks', () => {
    let mockOpenAI: any;

    beforeEach(() => {
      mockOpenAI = {
        chat: {
          completions: {
            create: vi.fn(),
          },
        },
      };
    });

    it('supports evaluateOpportunity alias method', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 1 });
      const mockLLMResponse = {
        score: 85,
        fitReason: 'Strong match',
        proposal: 'Proposal text',
      };

      mockOpenAI.chat.completions.create.mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify(mockLLMResponse) } }],
      });

      const result = await evaluator.evaluateOpportunity(sampleFreelanceOpportunity, sampleProfile);
      expect(result.score).toBe(85);
      expect(result.passedFilter).toBe(true);
    });

    it('evaluates freelance track and returns proposal citing portfolio project', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 1 });
      const mockLLMResponse: EvaluationResponse = {
        score: 92,
        fitReason: 'Exceptional fit with Next.js, Node.js and PostgreSQL requirements',
        proposal: 'Hi Acme team, I saw your need for an expert Next.js dashboard. In my project GigPulse Engine (https://github.com/example/gigpulse), I implemented a similar real-time dashboard. Milestone 1: $2,500, Milestone 2: $2,500.',
        screeningAnswers: {
          'Years of experience?': '8+ years',
        },
      };

      mockOpenAI.chat.completions.create.mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify(mockLLMResponse) } }],
      });

      const result = await evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile);

      expect(result.score).toBe(92);
      expect(result.passedFilter).toBe(true);
      expect(result.fitReason).toBe(mockLLMResponse.fitReason);
      expect(result.proposal).toContain('GigPulse Engine');
      expect(result.proposal).toContain('Milestone 1');
      expect(result.screeningAnswers).toEqual({ 'Years of experience?': '8+ years' });

      expect(mockOpenAI.chat.completions.create).toHaveBeenCalledWith({
        model: 'gpt-4o-mini',
        temperature: 0.3,
        response_format: { type: 'json_object' },
        messages: expect.arrayContaining([
          expect.objectContaining({ role: 'system' }),
          expect.objectContaining({ role: 'user' }),
        ]),
      });
    });

    it('evaluates job track and returns tailored employment cover letter', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 1 });
      const mockLLMResponse: EvaluationResponse = {
        score: 88,
        fitReason: 'Strong leadership and distributed systems background',
        proposal: 'Dear Hiring Manager at StreamGlobal,\n\nI am writing to express my strong interest in the Staff Backend Infrastructure Engineer position...',
      };

      mockOpenAI.chat.completions.create.mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify(mockLLMResponse) } }],
      });

      const result = await evaluator.evaluate(sampleJobOpportunity, sampleProfile);

      expect(result.score).toBe(88);
      expect(result.passedFilter).toBe(true);
      expect(result.proposal).toContain('Dear Hiring Manager');
      expect(result.screeningAnswers).toBeUndefined();
    });

    it('marks passedFilter false when score is below 70 threshold', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 1 });
      const mockLLMResponse: EvaluationResponse = {
        score: 62,
        fitReason: 'Candidate lacks Go and Kafka production experience required for this role',
        proposal: 'I am applying for the role...',
      };

      mockOpenAI.chat.completions.create.mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify(mockLLMResponse) } }],
      });

      const result = await evaluator.evaluate(sampleJobOpportunity, sampleProfile);

      expect(result.score).toBe(62);
      expect(result.passedFilter).toBe(false);
    });

    it('marks passedFilter true when score is exactly 70 threshold', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 1 });
      const mockLLMResponse: EvaluationResponse = {
        score: 70,
        fitReason: 'Acceptable match meeting core requirements',
        proposal: 'Proposal text...',
      };

      mockOpenAI.chat.completions.create.mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify(mockLLMResponse) } }],
      });

      const result = await evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile);

      expect(result.score).toBe(70);
      expect(result.passedFilter).toBe(true);
    });

    it('provides safe defaults when LLM returns incomplete or out-of-range fields', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 1 });
      const incompleteResponse = {
        score: 150, // Should be clamped to 100
        // fitReason omitted
        // proposal omitted
        screeningAnswers: 'not an object', // Should be undefined
      };

      mockOpenAI.chat.completions.create.mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify(incompleteResponse) } }],
      });

      const result = await evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile);

      expect(result.score).toBe(100);
      expect(result.fitReason).toBe('');
      expect(result.proposal).toBe('');
      expect(result.screeningAnswers).toBeUndefined();
      expect(result.passedFilter).toBe(true);
    });

    it('defaults score to 0 when LLM returns non-number or negative score', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 1 });
      const negativeResponse = {
        score: -20,
        fitReason: 'Unqualified',
        proposal: '',
      };

      mockOpenAI.chat.completions.create
        .mockResolvedValueOnce({
          choices: [{ message: { content: JSON.stringify(negativeResponse) } }],
        })
        .mockResolvedValueOnce({
          choices: [{ message: { content: JSON.stringify({ score: 0, fitReason: 'Zero', proposal: '' }) } }],
        })
        .mockResolvedValueOnce({
          choices: [{ message: { content: JSON.stringify({ score: 'not-a-number', fitReason: 'Invalid', proposal: '' }) } }],
        })
        .mockResolvedValueOnce({
          choices: [{ message: { content: JSON.stringify({ fitReason: 'Missing score', proposal: '' }) } }],
        });

      const result1 = await evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile);
      expect(result1.score).toBe(0);
      expect(result1.passedFilter).toBe(false);

      const result2 = await evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile);
      expect(result2.score).toBe(0);
      expect(result2.passedFilter).toBe(false);

      const result3 = await evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile);
      expect(result3.score).toBe(0);

      const result4 = await evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile);
      expect(result4.score).toBe(0);
    });

    it('handles markdown code fences in LLM response JSON', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 1 });
      const rawJson = JSON.stringify({
        score: 78,
        fitReason: 'Good match',
        proposal: 'Custom proposal',
      });

      mockOpenAI.chat.completions.create.mockResolvedValueOnce({
        choices: [{ message: { content: `\`\`\`json\n${rawJson}\n\`\`\`` } }],
      });

      const result = await evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile);

      expect(result.score).toBe(78);
      expect(result.passedFilter).toBe(true);
      expect(result.proposal).toBe('Custom proposal');
    });

    it('throws error when LLM response is not valid JSON', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 1 });

      mockOpenAI.chat.completions.create.mockResolvedValueOnce({
        choices: [{ message: { content: 'This is not json at all' } }],
      });

      await expect(evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile)).rejects.toThrow(
        /Failed to parse AI response as JSON/
      );
    });

    it('throws descriptive error when LLM response is null or non-object JSON', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 1 });

      mockOpenAI.chat.completions.create.mockResolvedValueOnce({
        choices: [{ message: { content: 'null' } }],
      });

      await expect(evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile)).rejects.toThrow(
        'Invalid JSON format: expected a non-null object'
      );

      mockOpenAI.chat.completions.create.mockResolvedValueOnce({
        choices: [{ message: { content: '[]' } }],
      });

      await expect(evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile)).rejects.toThrow(
        'Invalid JSON format: expected a non-null object'
      );

      mockOpenAI.chat.completions.create.mockResolvedValueOnce({
        choices: [{ message: { content: '"string-only"' } }],
      });

      await expect(evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile)).rejects.toThrow(
        'Invalid JSON format: expected a non-null object'
      );
    });

    it('throws error when LLM response content is empty', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 1 });

      mockOpenAI.chat.completions.create.mockResolvedValueOnce({
        choices: [{ message: { content: null } }],
      });

      await expect(evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile)).rejects.toThrow(
        /Empty completion content returned by AI/
      );
    });
  });

  describe('src/ai/evaluator.ts - Transient Error Retries & Backoff', () => {
    let mockOpenAI: any;

    beforeEach(() => {
      mockOpenAI = {
        chat: {
          completions: {
            create: vi.fn(),
          },
        },
      };
    });

    it('retries on 429 rate limit error and succeeds on 2nd attempt', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 5 });

      const rateLimitError = new Error('Rate limit reached');
      (rateLimitError as any).status = 429;

      const successResponse = {
        score: 80,
        fitReason: 'Great fit',
        proposal: 'Proposal text',
      };

      mockOpenAI.chat.completions.create
        .mockRejectedValueOnce(rateLimitError)
        .mockResolvedValueOnce({
          choices: [{ message: { content: JSON.stringify(successResponse) } }],
        });

      const result = await evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile);

      expect(mockOpenAI.chat.completions.create).toHaveBeenCalledTimes(2);
      expect(result.score).toBe(80);
      expect(result.passedFilter).toBe(true);
    });

    it('retries on 503 service unavailable error and succeeds on 3rd attempt', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 5 });

      const serverError = new Error('Service Unavailable');
      (serverError as any).status = 503;

      const successResponse = {
        score: 85,
        fitReason: 'High match',
        proposal: 'Ready to build',
      };

      mockOpenAI.chat.completions.create
        .mockRejectedValueOnce(serverError)
        .mockRejectedValueOnce(serverError)
        .mockResolvedValueOnce({
          choices: [{ message: { content: JSON.stringify(successResponse) } }],
        });

      const result = await evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile);

      expect(mockOpenAI.chat.completions.create).toHaveBeenCalledTimes(3);
      expect(result.score).toBe(85);
    });

    it('retries on network transient error ECONNRESET', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 5 });

      const netError = new Error('Connection reset');
      (netError as any).code = 'ECONNRESET';

      const successResponse = {
        score: 82,
        fitReason: 'Solid match',
        proposal: 'Ready',
      };

      mockOpenAI.chat.completions.create
        .mockRejectedValueOnce(netError)
        .mockResolvedValueOnce({
          choices: [{ message: { content: JSON.stringify(successResponse) } }],
        });

      const result = await evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile);

      expect(mockOpenAI.chat.completions.create).toHaveBeenCalledTimes(2);
      expect(result.score).toBe(82);
    });

    it('retries on 502 Bad Gateway and rate limit error in message string', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 5 });

      const badGateway = new Error('Bad Gateway');
      (badGateway as any).status = 502;

      const rateLimitMsg = new Error('You exceeded your current rate limit');

      const successResponse = {
        score: 88,
        fitReason: 'Recovered',
        proposal: 'Ready',
      };

      mockOpenAI.chat.completions.create
        .mockRejectedValueOnce(badGateway)
        .mockRejectedValueOnce(rateLimitMsg)
        .mockResolvedValueOnce({
          choices: [{ message: { content: JSON.stringify(successResponse) } }],
        });

      const result = await evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile);

      expect(mockOpenAI.chat.completions.create).toHaveBeenCalledTimes(3);
      expect(result.score).toBe(88);
    });

    it('retries on ECONNREFUSED network error', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 5 });

      const refusedError = new Error('Connection refused');
      (refusedError as any).code = 'ECONNREFUSED';

      const successResponse = {
        score: 85,
        fitReason: 'Match',
        proposal: 'Proposal',
      };

      mockOpenAI.chat.completions.create
        .mockRejectedValueOnce(refusedError)
        .mockResolvedValueOnce({
          choices: [{ message: { content: JSON.stringify(successResponse) } }],
        });

      const result = await evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile);

      expect(mockOpenAI.chat.completions.create).toHaveBeenCalledTimes(2);
      expect(result.score).toBe(85);
    });

    it('does not retry when thrown error is a primitive non-object', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 5 });

      mockOpenAI.chat.completions.create.mockRejectedValueOnce('string error');

      await expect(evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile)).rejects.toBe('string error');
      expect(mockOpenAI.chat.completions.create).toHaveBeenCalledTimes(1);
    });

    it('fails after exceeding max retries on persistent 500 error', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 5, maxRetries: 3 });

      const serverError = new Error('Internal Server Error');
      (serverError as any).status = 500;

      mockOpenAI.chat.completions.create.mockRejectedValue(serverError);

      await expect(evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile)).rejects.toThrow(
        'Internal Server Error'
      );

      // Initial call + 3 retries = 4 calls total
      expect(mockOpenAI.chat.completions.create).toHaveBeenCalledTimes(4);
    });

    it('does not retry on non-transient 400 Bad Request error', async () => {
      const evaluator = new AIEvaluator(mockConfig, mockOpenAI, { retryDelayMs: 5 });

      const clientError = new Error('Bad Request: Invalid model parameters');
      (clientError as any).status = 400;

      mockOpenAI.chat.completions.create.mockRejectedValueOnce(clientError);

      await expect(evaluator.evaluate(sampleFreelanceOpportunity, sampleProfile)).rejects.toThrow(
        'Bad Request: Invalid model parameters'
      );

      expect(mockOpenAI.chat.completions.create).toHaveBeenCalledTimes(1);
    });

    it('instantiates default OpenAI client if none provided in constructor', () => {
      const evaluator = new AIEvaluator(mockConfig);
      expect((evaluator as any).client).toBeInstanceOf(OpenAI);
    });
  });
});
