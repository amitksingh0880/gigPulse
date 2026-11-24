# GigPulse: Opportunity Discovery & 1-Click Dispatch Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a TypeScript/Node.js event-driven system that polls freelance and job opportunities 24/7, filters scams and evaluates match scores via a pluggable LLM, sends instant 1-click mobile push alerts via Telegram, and serves a local Web Dashboard with a dedicated Excel-style audit grid.

**Architecture:** A modular, dual-track engine (`SourceAdapter` interface for freelance contracts and employment jobs) feeding an SQLite deduplication and CRM layer (`better-sqlite3`), evaluated by an OpenAI-compatible LLM client (supporting Gemini, OpenAI, Groq, Ollama), dispatched to a `grammY` Telegram bot with 1-click execution (SMTP email / browser launch), and paired with a local React/Tailwind web dashboard.

**Tech Stack:** TypeScript, Node.js (v20+), `grammY`, `better-sqlite3`, `rss-parser`, `nodemailer`, `openai` SDK, `zod`, `vitest`, Vite + React + Tailwind CSS.

**Spec:** `docs/superpowers/specs/2026-11-24-freelance-auto-apply-design.md`

## Global Constraints
- **Language & Runtime:** TypeScript compiled with `tsc` / executed with `tsx` on Node.js v20.11.0.
- **Zero-Bidding-Fee Rule:** Commercial platforms with quotas (Freelancer, Guru, Upwork) must strictly respect monthly free limits (`quota_tracking` table) and auto-freeze alerts once the quota is reached so the user is never charged.
- **Configurable LLM:** LLM provider endpoint (`base_url`, `api_key`, `model`) must be entirely swappable via `config.yaml` / `.env` without changing source code.
- **Assisted Review:** The execution bridge must never perform blind unattended form submissions on protected platforms; web opportunities launch the browser with the proposal staged for a 2-second visual review.
- **DRY & Reusability:** Zero unnecessary code duplication; APIs use generic CRUD handlers, and UI uses modular Shadcn-style components.

## Review Focus
1. **Malformatted RSS/API Feeds:** An external feed returning malformed XML, missing fields, or empty descriptions must be safely logged and skipped without crashing the daemon loop.
2. **LLM Provider Outage or Rate Limit:** Network timeouts or 429 errors from the LLM provider must trigger exponential backoff and queue the opportunity for retry rather than dropping it silently.
3. **Database Concurrency & Locking:** Synchronous SQLite operations via `better-sqlite3` with WAL mode enabled to prevent `SQLITE_BUSY` errors when the poller, web server, and Telegram callbacks write simultaneously.
4. **Quiet Hours Edge Cases:** Opportunities detected during quiet hours (e.g., 23:00 to 07:00) must be persisted with status `HELD` and cleanly released as a consolidated "Morning Digest" at exactly 07:00.
5. **Excel Export Completeness:** The export endpoint must correctly handle multiline cover letters, special characters, and null fields without corrupting CSV/Excel structure.

---

### Task 1: Project Scaffolding & Configuration Schema

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `src/config/schema.ts`
- Create: `src/config/index.ts`
- Create: `config.example.yaml`
- Test: `tests/config.test.ts`

**Interfaces:**
- Consumes: Environment variables and `config.yaml`
- Produces: `AppConfig` type and `loadConfig(): AppConfig` function

- [ ] **Step 1: Write the failing test for configuration loading**
- [ ] **Step 2: Run test to verify it fails**
- [ ] **Step 3: Implement project scaffolding, `package.json`, `tsconfig.json`, and `src/config/schema.ts`**
- [ ] **Step 4: Run test to verify it passes**
- [ ] **Step 5: Commit**

---

### Task 2: Core Data Types & SQLite Storage Layer

**Files:**
- Create: `src/types/index.ts`
- Create: `src/db/schema.sql`
- Create: `src/db/database.ts`
- Test: `tests/db.test.ts`

**Interfaces:**
- Consumes: `AppConfig` from Task 1
- Produces: `DatabaseService` class:
  - `init(): void`
  - `isOpportunitySeen(sourceId: string, platform: string): boolean`
  - `saveOpportunity(opp: Opportunity): void`
  - `saveEvaluation(evalRecord: Evaluation): void`
  - `getOpportunities(filter?: { track?: string, status?: string }): OpportunityWithEval[]`
  - `updateStatus(id: string, status: string, notes?: string): void`
  - `checkAndUpdateQuota(platform: string, limit: number): boolean`

- [ ] **Step 1: Write the failing test for SQLite operations**
- [ ] **Step 2: Run test to verify it fails**
- [ ] **Step 3: Implement `schema.sql` and `DatabaseService` using `better-sqlite3`**
- [ ] **Step 4: Run test to verify it passes**
- [ ] **Step 5: Commit**

---

### Task 3: Pluggable Ingestion Engine & Free Adapters

**Files:**
- Create: `src/ingestion/adapter.ts`
- Create: `src/ingestion/adapters/remoteok.ts`
- Create: `src/ingestion/adapters/weworkremotely.ts`
- Create: `src/ingestion/adapters/hackernews.ts`
- Create: `src/ingestion/poller.ts`
- Test: `tests/ingestion.test.ts`

**Interfaces:**
- Consumes: `SourceAdapter`, `Opportunity` from Task 2
- Produces: `PollerEngine` class:
  - `registerAdapter(adapter: SourceAdapter): void`
  - `pollAll(): Promise<Opportunity[]>`

- [x] **Step 1: Write the failing test for Ingestion Poller and Adapters**
- [x] **Step 2: Run test to verify it fails**
- [x] **Step 3: Implement `RemoteOKAdapter`, `WeWorkRemotelyAdapter`, and `HackerNewsAdapter`, plus `PollerEngine`**
- [x] **Step 4: Run test to verify it passes**
- [x] **Step 5: Commit**

---

### Task 4: AI Qualification, Scam Filter & Contextual Synthesizer

**Files:**
- Create: `src/ai/client.ts`
- Create: `src/ai/evaluator.ts`
- Create: `src/ai/prompts.ts`
- Create: `profile.example.json`
- Test: `tests/ai.test.ts`

**Interfaces:**
- Consumes: `Opportunity` from Task 2, `AppConfig` from Task 1, `profile.json`
- Produces: `AIEvaluator` class:
  - `evaluateOpportunity(opp: Opportunity, profile: UserProfile): Promise<EvaluationResult>`

- [ ] **Step 1: Write the failing test for AI Evaluator and scam filtering**
- [ ] **Step 2: Run test to verify it fails**
- [ ] **Step 3: Implement `AIEvaluator` using OpenAI SDK with pluggable `baseURL` and `apiKey`**
- [ ] **Step 4: Run test to verify it passes**
- [ ] **Step 5: Commit**

---

### Task 5: Telegram Bot Dispatcher with Interactive Cards

**Files:**
- Create: `src/bot/telegram.ts`
- Create: `src/bot/keyboards.ts`
- Create: `src/bot/formatters.ts`
- Test: `tests/bot.test.ts`

**Interfaces:**
- Consumes: `grammY`, `DatabaseService`, `Opportunity`, `Evaluation`
- Produces: `TelegramBotService` class:
  - `start(): Promise<void>`
  - `sendOpportunityAlert(opp: Opportunity, evalResult: EvaluationResult): Promise<void>`
  - `sendMorningDigest(opps: Array<{ opp: Opportunity, evalResult: EvaluationResult }>): Promise<void>`

- [ ] **Step 1: Write the failing test for Telegram alert formatting and actions**
- [ ] **Step 2: Run test to verify it fails**
- [ ] **Step 3: Implement `TelegramBotService` using `grammY`**
- [ ] **Step 4: Run test to verify it passes**
- [ ] **Step 5: Commit**

---

### Task 6: Execution Bridge (Direct SMTP & Browser Clipboard Launcher)

**Files:**
- Create: `src/execution/mailer.ts`
- Create: `src/execution/launcher.ts`
- Test: `tests/execution.test.ts`

**Interfaces:**
- Consumes: `AppConfig`, `Opportunity`, `Evaluation`
- Produces: `ExecutionBridge` class:
  - `sendDirectEmail(to: string, subject: string, body: string): Promise<boolean>`
  - `launchBrowserAssisted(url: string, proposalText: string): Promise<{ url: string, clipboardPrepared: boolean }>`

- [ ] **Step 1: Write the failing test for Execution Bridge**
- [ ] **Step 2: Run test to verify it fails**
- [ ] **Step 3: Implement `nodemailer` SMTP client and browser launcher**
- [ ] **Step 4: Run test to verify it passes**
- [ ] **Step 5: Commit**

---

### Task 7: Next.js Web UI & Dedicated Excel-Style Data Grid

**Files:**
- Create: `web/package.json` (Next.js 14/15, React 19/18, Tailwind CSS, Lucide icons, Shadcn UI)
- Create: `web/src/app/page.tsx` (Dashboard overview & live feed)
- Create: `web/src/app/excel/page.tsx` (Dedicated Excel-Style Data Grid View)
- Create: `web/src/app/profile/page.tsx` (Profile & Portfolio Editor)
- Create: `web/src/app/api/opportunities/route.ts` (Next.js API Route connecting to DatabaseService)
- Create: `web/src/app/api/opportunities/[id]/status/route.ts`
- Create: `web/src/app/api/export/excel/route.ts` (1-Click CSV/Excel export)
- Create: `web/src/components/ExcelDataGrid.tsx` (Shadcn Table, sorting, filtering, status dropdowns, proposal drawer)
- Test: `tests/api.test.ts` (Testing Next.js API handlers / database bridge with 100% Vitest coverage)


**Interfaces:**
- Consumes: `DatabaseService`
- Produces: REST API endpoints:
  - `GET /api/opportunities`: Generic query with filters.
  - `POST /api/opportunities/:id/status`: Generic status update.
  - `GET /api/export/excel`: Exports `.xlsx` / `.csv`.
  - `GET /api/profile` & `PUT /api/profile`: Profile management.

- [ ] **Step 1: Write the failing test for Web API & Excel export endpoints**
- [ ] **Step 2: Run test to verify it fails**
- [ ] **Step 3: Implement Express server and React + Tailwind + Shadcn-style UI with ExcelDataGrid component**
- [ ] **Step 4: Run test to verify it passes**
- [ ] **Step 5: Commit**

---

### Task 8: End-to-End Orchestrator, CLI & Full Verification

**Files:**
- Create: `src/orchestrator.ts`
- Create: `src/index.ts`
- Test: `tests/e2e.test.ts`

**Interfaces:**
- Consumes: Tasks 1 through 7
- Produces: Main daemon process starting poller loop, Telegram bot, and web server with clean SIGINT/SIGTERM shutdown.

- [ ] **Step 1: Write the failing E2E integration test**
- [ ] **Step 2: Run test to verify it fails**
- [ ] **Step 3: Implement `src/orchestrator.ts` and `src/index.ts`**
- [ ] **Step 4: Run all test suites to verify full pass**
- [ ] **Step 5: Commit**
