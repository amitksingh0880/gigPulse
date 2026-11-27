import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { ConfigSchema, loadConfigFromObject, loadConfig, substituteEnvVars } from '../src/config/index.js';
import { LocalOutreachConfigSchema } from '../src/config/schema.js';

describe('Configuration Schema & Loader', () => {
  const validRawConfig = {
    telegram: {
      botToken: '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11',
      chatId: '987654321',
    },
    llm: {
      provider: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
      apiKey: 'test-llm-api-key',
      model: 'gemini-2.0-flash',
      temperature: 0.3,
    },
    quietHours: {
      enabled: true,
      start: '23:00',
      end: '07:00',
    },
    filtering: {
      minBudget: 150,
      bannedKeywords: ['unpaid', 'equity only', 'rev share'],
    },
    smtp: {
      host: 'smtp.gmail.com',
      port: 587,
      user: 'test@example.com',
      pass: 'secretpassword',
      from: 'GigPulse <test@example.com>',
    },
  };

  describe('ConfigSchema & loadConfigFromObject', () => {
    it('should successfully validate a complete valid configuration', () => {
      const config = loadConfigFromObject(validRawConfig);
      expect(config.telegram.botToken).toBe('123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11');
      expect(config.telegram.chatId).toBe('987654321');
      expect(config.llm.provider).toBe('gemini');
      expect(config.llm.baseUrl).toBe('https://generativelanguage.googleapis.com/v1beta/openai/');
      expect(config.llm.apiKey).toBe('test-llm-api-key');
      expect(config.llm.model).toBe('gemini-2.0-flash');
      expect(config.llm.temperature).toBe(0.3);
      expect(config.quietHours.enabled).toBe(true);
      expect(config.quietHours.start).toBe('23:00');
      expect(config.quietHours.end).toBe('07:00');
      expect(config.filtering.minBudget).toBe(150);
      expect(config.filtering.bannedKeywords).toEqual(['unpaid', 'equity only', 'rev share']);
      expect(config.smtp?.host).toBe('smtp.gmail.com');
      expect(config.smtp?.port).toBe(587);
    });

    it('should support snake_case configuration keys by normalizing to camelCase', () => {
      const snakeCaseConfig = {
        telegram: {
          bot_token: 'bot-token-snake',
          chat_id: 'chat-id-snake',
        },
        llm: {
          provider: 'ollama',
          base_url: 'http://localhost:11434/v1',
          api_key: 'ollama-key',
          model: 'llama3.1',
          temperature: 0.5,
        },
        quiet_hours: {
          enabled: true,
          start: '22:00',
          end: '06:00',
        },
        filtering: {
          min_budget: 250,
          banned_keywords: ['crypto', 'nft'],
        },
      };

      const config = loadConfigFromObject(snakeCaseConfig);
      expect(config.telegram.botToken).toBe('bot-token-snake');
      expect(config.telegram.chatId).toBe('chat-id-snake');
      expect(config.llm.baseUrl).toBe('http://localhost:11434/v1');
      expect(config.llm.apiKey).toBe('ollama-key');
      expect(config.quietHours.start).toBe('22:00');
      expect(config.quietHours.end).toBe('06:00');
      expect(config.filtering.minBudget).toBe(250);
      expect(config.filtering.bannedKeywords).toEqual(['crypto', 'nft']);
    });

    it('should apply defaults for optional/defaulted fields', () => {
      const minimalConfig = {
        telegram: {
          botToken: 'token123',
          chatId: 'chat456',
        },
        llm: {
          apiKey: 'sk-test',
        },
      };

      const config = loadConfigFromObject(minimalConfig);
      expect(config.llm.provider).toBe('custom');
      expect(config.llm.baseUrl).toBe('https://generativelanguage.googleapis.com/v1beta/openai/');
      expect(config.llm.model).toBe('gemini-2.0-flash');
      expect(config.llm.temperature).toBe(0.3);
      expect(config.quietHours.enabled).toBe(false);
      expect(config.quietHours.start).toBe('23:00');
      expect(config.quietHours.end).toBe('07:00');
      expect(config.filtering.minBudget).toBe(100);
      expect(config.filtering.bannedKeywords).toEqual([]);
      expect(config.smtp).toBeUndefined();
      expect(config.localOutreach).toEqual({
        enabled: false,
        cities: [],
        categories: [
          'clinic',
          'dentist',
          'lawyer',
          'restaurant',
          'contractor',
          'plumber',
          'electrician',
          'salon',
        ],
        maxDailyEmails: 20,
        searchRadiusKm: 15,
        senderName: 'Freelance Web Specialist',
        physicalAddress: 'Remote / Available Worldwide',
        pollIntervalMs: 21600000,
      });
    });

    it('should throw validation error when required fields are missing', () => {
      const missingBotToken = {
        telegram: {
          chatId: '123',
        },
        llm: {
          apiKey: 'key',
        },
      };
      expect(() => loadConfigFromObject(missingBotToken)).toThrow();

      const missingApiKey = {
        telegram: {
          botToken: 'tok',
          chatId: '123',
        },
        llm: {},
      };
      expect(() => loadConfigFromObject(missingApiKey)).toThrow();
    });

    it('should throw validation error when types are invalid', () => {
      const invalidTemperature = {
        ...validRawConfig,
        llm: {
          ...validRawConfig.llm,
          temperature: 'not-a-number' as any,
        },
      };
      expect(() => loadConfigFromObject(invalidTemperature)).toThrow();

      const invalidTimeFormat = {
        ...validRawConfig,
        quietHours: {
          ...validRawConfig.quietHours,
          start: '25:99',
        },
      };
      expect(() => loadConfigFromObject(invalidTimeFormat)).toThrow();
    });

    it('should allow optional smtp to be omitted entirely', () => {
      const { smtp, ...withoutSmtp } = validRawConfig;
      const config = loadConfigFromObject(withoutSmtp);
      expect(config.smtp).toBeUndefined();
    });

    it('should validate and parse custom localOutreach configuration', () => {
      const customConfig = {
        ...validRawConfig,
        localOutreach: {
          enabled: true,
          cities: ['Berlin', 'Munich'],
          categories: ['dentist', 'clinic'],
          maxDailyEmails: 50,
          searchRadiusKm: 25,
          senderName: 'Web Growth Agency',
          physicalAddress: '123 Tech Blvd, Austin, TX',
          pollIntervalMs: 3600000,
        },
      };

      const config = loadConfigFromObject(customConfig);
      expect(config.localOutreach.enabled).toBe(true);
      expect(config.localOutreach.cities).toEqual(['Berlin', 'Munich']);
      expect(config.localOutreach.categories).toEqual(['dentist', 'clinic']);
      expect(config.localOutreach.maxDailyEmails).toBe(50);
      expect(config.localOutreach.searchRadiusKm).toBe(25);
      expect(config.localOutreach.senderName).toBe('Web Growth Agency');
      expect(config.localOutreach.physicalAddress).toBe('123 Tech Blvd, Austin, TX');
      expect(config.localOutreach.pollIntervalMs).toBe(3600000);
    });

    it('should support snake_case keys in local_outreach configuration', () => {
      const snakeCaseConfig = {
        ...validRawConfig,
        local_outreach: {
          enabled: true,
          cities: ['Tokyo'],
          categories: ['salon'],
          max_daily_emails: 15,
          search_radius_km: 10,
          sender_name: 'Studio Design',
          physical_address: 'Shibuya, Tokyo',
          poll_interval_ms: 7200000,
        },
      };

      const config = loadConfigFromObject(snakeCaseConfig);
      expect(config.localOutreach.enabled).toBe(true);
      expect(config.localOutreach.cities).toEqual(['Tokyo']);
      expect(config.localOutreach.categories).toEqual(['salon']);
      expect(config.localOutreach.maxDailyEmails).toBe(15);
      expect(config.localOutreach.searchRadiusKm).toBe(10);
      expect(config.localOutreach.senderName).toBe('Studio Design');
      expect(config.localOutreach.physicalAddress).toBe('Shibuya, Tokyo');
      expect(config.localOutreach.pollIntervalMs).toBe(7200000);
    });

    it('should throw validation error when localOutreach values are invalid', () => {
      const invalidMaxDaily = {
        ...validRawConfig,
        localOutreach: {
          maxDailyEmails: -1,
        },
      };
      expect(() => loadConfigFromObject(invalidMaxDaily)).toThrow();

      const invalidRadius = {
        ...validRawConfig,
        localOutreach: {
          searchRadiusKm: -5,
        },
      };
      expect(() => loadConfigFromObject(invalidRadius)).toThrow();

      const invalidPollInterval = {
        ...validRawConfig,
        localOutreach: {
          pollIntervalMs: 0,
        },
      };
      expect(() => loadConfigFromObject(invalidPollInterval)).toThrow();
    });
  });

  describe('substituteEnvVars', () => {
    it('should replace variables from process.env and respect fallback defaults', () => {
      process.env.SAMPLE_VAR = 'hello';
      delete process.env.UNSET_VAR;

      const input = 'Var: ${SAMPLE_VAR}, Defaulted: ${UNSET_VAR:-fallback_value}, Empty: ${UNSET_VAR}';
      const output = substituteEnvVars(input);

      expect(output).toBe('Var: hello, Defaulted: fallback_value, Empty: ');

      delete process.env.SAMPLE_VAR;
    });
  });

  describe('loadConfig file loader', () => {
    let tempDir: string;

    beforeEach(() => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gigpulse-test-'));
    });

    afterEach(() => {
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('should load configuration from a valid YAML file with env var substitution', () => {
      process.env.TEST_TELEGRAM_BOT_TOKEN = 'env-bot-token-999';
      process.env.TEST_LLM_KEY = 'env-llm-secret-key';

      const yamlContent = `
telegram:
  botToken: "\${TEST_TELEGRAM_BOT_TOKEN}"
  chatId: "12345"
llm:
  provider: "ollama"
  baseUrl: "http://localhost:11434/v1"
  apiKey: "\${TEST_LLM_KEY}"
  model: "llama3.1"
quietHours:
  enabled: false
filtering:
  minBudget: 200
  bannedKeywords:
    - "crypto"
`;
      const yamlPath = path.join(tempDir, 'test-config.yaml');
      fs.writeFileSync(yamlPath, yamlContent, 'utf-8');

      const config = loadConfig(yamlPath);
      expect(config.telegram.botToken).toBe('env-bot-token-999');
      expect(config.llm.apiKey).toBe('env-llm-secret-key');
      expect(config.llm.provider).toBe('ollama');
      expect(config.filtering.minBudget).toBe(200);
      expect(config.filtering.bannedKeywords).toContain('crypto');

      delete process.env.TEST_TELEGRAM_BOT_TOKEN;
      delete process.env.TEST_LLM_KEY;
    });

    it('should validate config.example.yaml cleanly', () => {
      process.env.LLM_API_KEY = 'mock-llm-key';
      process.env.SMTP_PASS = 'mock-smtp-pass';

      const examplePath = path.resolve(__dirname, '../config.example.yaml');
      expect(fs.existsSync(examplePath)).toBe(true);

      const config = loadConfig(examplePath);
      expect(config.telegram.botToken).toBe('123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11');
      expect(config.llm.apiKey).toBe('mock-llm-key');
      expect(config.smtp?.pass).toBe('mock-smtp-pass');
      expect(config.quietHours.enabled).toBe(true);

      delete process.env.LLM_API_KEY;
      delete process.env.SMTP_PASS;
    });

    it('should throw error when config file does not exist', () => {
      expect(() => loadConfig(path.join(tempDir, 'non-existent.yaml'))).toThrow();
    });
  });
});
