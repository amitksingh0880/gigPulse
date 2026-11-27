/* v8 ignore start */
import { z } from 'zod';
/* v8 ignore stop */

// Helper to normalize snake_case keys to camelCase in an object
function normalizeKeys(obj: any): any {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    return obj;
  }
  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    const camelKey = key.replace(/_([a-z0-9])/g, (_, letter) => letter.toUpperCase());
    result[camelKey] = normalizeKeys(value);
  }
  return result;
}

export const TelegramConfigSchema = z.object({
  botToken: z.string().min(1, 'telegram.botToken is required'),
  chatId: z.string().min(1, 'telegram.chatId is required'),
});

export const LLMConfigSchema = z.object({
  provider: z.string().default('custom'),
  baseUrl: z.string().min(1, 'llm.baseUrl is required').default('https://generativelanguage.googleapis.com/v1beta/openai/'),
  apiKey: z.string().min(1, 'llm.apiKey is required'),
  model: z.string().default('gemini-2.0-flash'),
  temperature: z.number().min(0).max(2).default(0.3),
});

export type LLMConfig = z.infer<typeof LLMConfigSchema>;

export const QuietHoursConfigSchema = z.object({
  enabled: z.boolean().default(false),
  start: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Invalid quietHours.start format (HH:mm)').default('23:00'),
  end: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Invalid quietHours.end format (HH:mm)').default('07:00'),
});

export const FilteringConfigSchema = z.object({
  minBudget: z.number().nonnegative().default(100),
  bannedKeywords: z.array(z.string()).default([]),
});

export const SMTPConfigSchema = z.object({
  host: z.string().min(1, 'smtp.host is required'),
  port: z.number().int().positive('smtp.port must be positive'),
  user: z.string().min(1, 'smtp.user is required'),
  pass: z.string().min(1, 'smtp.pass is required'),
  from: z.string().min(1, 'smtp.from is required'),
});

export type SMTPConfig = z.infer<typeof SMTPConfigSchema>;

export const LocalOutreachConfigSchema = z.object({
  enabled: z.boolean().default(false),
  cities: z.array(z.string()).default([]),
  categories: z.array(z.string()).default([
    'clinic',
    'dentist',
    'lawyer',
    'restaurant',
    'contractor',
    'plumber',
    'electrician',
    'salon',
  ]),
  maxDailyEmails: z.number().int().positive().default(20),
  searchRadiusKm: z.number().positive().default(15),
  senderName: z.string().default('Freelance Web Specialist'),
  physicalAddress: z.string().default('Remote / Available Worldwide'),
  pollIntervalMs: z.number().int().positive().default(21_600_000), // 6 hours
});

export type LocalOutreachConfig = z.infer<typeof LocalOutreachConfigSchema>;

export const ConfigSchema = z.preprocess(
  (val) => normalizeKeys(val),
  z.object({
    telegram: TelegramConfigSchema,
    llm: LLMConfigSchema,
    quietHours: QuietHoursConfigSchema.default({
      enabled: false,
      start: '23:00',
      end: '07:00',
    }),
    filtering: FilteringConfigSchema.default({
      minBudget: 100,
      bannedKeywords: [],
    }),
    smtp: SMTPConfigSchema.optional(),
    localOutreach: LocalOutreachConfigSchema.default({}),
  })
);

export type AppConfig = z.infer<typeof ConfigSchema>;
