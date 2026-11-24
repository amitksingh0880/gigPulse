/* v8 ignore start */
import OpenAI from 'openai';
import type { LLMConfig } from '../config/schema.js';
/* v8 ignore stop */

/**
 * Factory function creating an OpenAI client instance configured with baseUrl, apiKey,
 * and optional custom headers. Enables seamless interoperability with any OpenAI-compatible
 * endpoint (Google Gemini, Groq, OpenAI, Ollama, etc.).
 */
export function createAIClient(config: LLMConfig, customHeaders?: Record<string, string>): OpenAI {
  return new OpenAI({
    baseURL: config.baseUrl,
    apiKey: config.apiKey,
    defaultHeaders: customHeaders,
  });
}
