# Task 8 Brief: End-to-End Orchestrator, CLI & Full Verification

## Objectives
- Implement `src/orchestrator.ts`:
  - `GigPulseOrchestrator` class wiring together:
    - `DatabaseService` (`src/db/database.ts`)
    - `PollerEngine` (`src/ingestion/poller.ts`) with default adapters (`RemoteOKAdapter`, `WeWorkRemotelyAdapter`, `HackerNewsAdapter`)
    - `AIEvaluator` (`src/ai/evaluator.ts`)
    - `ExecutionBridge` (`src/execution/bridge.ts`)
    - `TelegramBotService` (`src/bot/telegram.ts`)
  - Continuous loop:
    - Runs polling cycle with configured interval (e.g. 60 seconds with jitter).
    - Deduplicates against SQLite (`isOpportunitySeen`).
    - Evaluates new opportunities with `AIEvaluator` against user profile.
    - Drops scam/low-match items (<70%), persists evaluations.
    - Dispatches qualified items (score >= 70%) to Telegram with interactive action cards.
    - Evaluates quiet hours for morning digest.
  - Lifecycle: `start(): Promise<void>`, `stop(): Promise<void>`, `isRunning(): boolean`.
- Implement `src/index.ts`:
  - Main CLI entry point.
  - Loads configuration, boots orchestrator, registers OS signal handlers (`SIGINT`, `SIGTERM`, `uncaughtException`, `unhandledRejection`) for graceful shutdown.
- Write tests in `tests/e2e.test.ts` using Vitest:
  - Tests orchestrator initialization, full pipeline pass (mocked poller -> DB -> AI -> Telegram -> execution bridge), and graceful shutdown with 100% test coverage.
- Full project test suite verification:
  - Run `npx vitest run --coverage` and verify all tests across the entire project pass with 100% coverage.
  - Run `npx tsc --noEmit` and verify zero errors.

## Non-Goals & Rules
- Do NOT dispatch subagents.
- TDD: write failing test, verify fail, implement code, verify pass.
- Elite code quality: strict TypeScript, zero `any`, clean lifecycle.
- Maintain Vitest with 100% test coverage.
