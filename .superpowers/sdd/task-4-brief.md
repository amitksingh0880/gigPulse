# Task 4 Brief: AI Qualification, Scam Filter & Contextual Synthesizer

## Objectives
- Install `openai`:
  `npm install openai`
- Implement `src/ai/client.ts`:
  - Factory function `createAIClient(config: LLMConfig): OpenAI` returning OpenAI instance with pluggable `baseURL`, `apiKey`, and default headers.
- Implement `src/ai/prompts.ts`:
  - System prompts and user prompt templates for dual-track evaluation:
    - Track `freelance`: Evaluates project feasibility, selects best matching past project from `profile.projects`, drafts structured proposal with suggested timeline and milestone pricing.
    - Track `job`: Evaluates job requirements alignment, highlights relevant career achievements from `profile.resumeSummary`, drafts tailored cover letter.
  - JSON Schema definition for structured completion (score, fitReason, proposal, screeningAnswers).
- Implement `src/ai/evaluator.ts`:
  - `AIEvaluator` class.
  - Pre-filter rule engine:
    - Rejects if explicit numeric budget is below `config.filtering.minBudget`.
    - Rejects if title or description contains any phrase in `config.filtering.bannedKeywords` (case-insensitive).
    - If rejected by rule, returns `{ score: 0, fitReason: 'Rejected by keyword/budget rule: ...', proposal: '', passedFilter: false }` immediately without wasting an LLM API call.
  - LLM Evaluation:
    - Calls OpenAI-compatible chat completion with JSON response format.
    - Handles retry with exponential backoff on transient 429 / 5xx errors.
    - Parses structured response and returns `EvaluationResult`.
- Create `profile.example.json` with sample developer bio, tech stack, and portfolio projects with GitHub repos.
- Write tests in `tests/ai.test.ts` using Vitest:
  - Mock OpenAI client using `vi.fn()` / `vi.mock()`.
  - Test scam filter rejection, budget threshold, freelance track proposal generation, job track cover letter generation, and error retry behavior.
  - Maintain 100% test coverage across all files in `src/ai/`.
  - Run tests: `npx vitest run tests/ai.test.ts`.

## Non-Goals & Rules
- Do NOT dispatch subagents.
- TDD: write failing tests first, verify fail, implement code, verify pass.
- Code Quality Standard: Elite and purest level. Strict TypeScript (zero `any`, full type-safety), defensive error handling with exponential backoff on LLM retries, zero code duplication.
- Maintain Vitest with 100% test coverage across all methods and branches.
- Use central regex and constants from `src/utils/registry.ts`.
