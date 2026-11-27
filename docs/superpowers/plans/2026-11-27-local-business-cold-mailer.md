# Local Business Cold Outreach Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an autonomous local business discovery, digital presence auditing, AI cold pitch generation, and 1-click dispatch engine for GigPulse.

**Architecture:** Connects OpenStreetMap Overpass API discovery to an automated HTTP presence auditor (`PresenceAuditor`), evaluates digital deficiencies using dual-track AI prompts, enforces daily email limits with CAN-SPAM compliance, and delivers 1-click Telegram action cards and Web Excel Data Grid controls.

**Tech Stack:** TypeScript (strict, zero `any`), Zod, SQLite (better-sqlite3), Vitest, OpenAI SDK, Nodemailer, Next.js 16, Tailwind CSS.

**Spec:** `docs/superpowers/specs/2026-11-27-local-business-cold-mailer-design.md`

## Global Constraints

- Strict TypeScript with `noImplicitAny: true` and zero `any` types throughout.
- 100% statement and line coverage with Vitest on all new and modified components.
- $0 external API cost (OpenStreetMap Overpass API without paid proxies).
- CAN-SPAM compliance: mandatory physical address, sender name, and unsubscribe footer in all cold outreach emails.
- Decoupled batch polling (default: 6 hours) so Overpass discovery never delays the 60-second remote job board poller.

## Review Focus

1. **Missing Website & Missing Email (Greenfield Leads)**: Ensure greenfield businesses without emails are stored cleanly with phone/address and flagged as `MANUAL_OUTREACH` instead of crashing the emailer.
2. **Overpass API Rate Limits & Transient 429/504 Errors**: Ensure Overpass HTTP errors are cleanly isolated in `OverpassAdapter` without breaking the orchestrator cycle.
3. **Daily Email Quota Exceeded**: Ensure `MailerService` rejects cold email dispatch when `maxDailyEmails` is reached and leaves the opportunity in an unapplied state.
4. **Website Audit Network Timeouts & Malformed HTML**: Ensure `PresenceAuditor` handles hanging sockets (5s timeout), non-HTML responses, and missing `<meta name="viewport">` safely.
5. **Custom Email Subject Line Integrity**: Ensure custom AI-synthesized subject lines pass cleanly from evaluation metadata through `ExecutionBridge` to Nodemailer.

---

### Task 1: Configuration, Domain Types, & Database Schema Extensions

**Files:**
- Modify: `src/config/schema.ts`
- Modify: `src/types/index.ts`
- Modify: `src/db/database.ts`
- Modify: `src/db/schema.sql`
- Test: `tests/config.test.ts`
- Test: `tests/db.test.ts`

**Interfaces:**
- Produces: `LocalOutreachConfigSchema`, `TrackType` including `'local_lead'`, `LeadOpportunityMetadata`, `DatabaseService.getDailyOutreachCount(date: string): number`, `DatabaseService.incrementDailyOutreachCount(date: string): void`.

- [ ] **Step 1: Write the failing tests in `tests/config.test.ts` and `tests/db.test.ts`**
  - Add test in `tests/config.test.ts`: validates `localOutreach` config schema with `enabled`, `cities`, `categories`, `maxDailyEmails`, and `physicalAddress`.
  - Add test in `tests/db.test.ts`: validates storing `local_lead` track, metadata with phone and audit notes, and daily email outreach counter tracking.

- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run tests/config.test.ts tests/db.test.ts`
  - Expected: FAIL due to missing `localOutreach` in config and missing outreach counter in DB.

- [ ] **Step 3: Implement Schema & DB extensions**
  - In `src/config/schema.ts`: define `LocalOutreachConfigSchema` and attach to `AppConfigSchema`.
  - In `src/types/index.ts`: update `TrackType` to `'freelance' | 'job' | 'local_lead'`, add `LeadOpportunityMetadata`.
  - In `src/db/schema.sql` & `src/db/database.ts`: add `daily_outreach` tracking table, add `getDailyOutreachCount(date)` and `incrementDailyOutreachCount(date)` methods.

- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run tests/config.test.ts tests/db.test.ts`
  - Expected: PASS with 100% coverage.

- [ ] **Step 5: Commit**
  - Run: `git add src/config/schema.ts src/types/index.ts src/db/database.ts src/db/schema.sql tests/config.test.ts tests/db.test.ts && git commit -m "feat(db): extend config, types, and database for local lead outreach"`

---

### Task 2: Digital Presence Auditor (`src/ingestion/auditor.ts`)

**Files:**
- Create: `src/ingestion/auditor.ts`
- Test: `tests/auditor.test.ts`

**Interfaces:**
- Consumes: `EMAIL_REGEX` from `src/utils/registry.ts`.
- Produces: `PresenceAuditor.audit(websiteUrl?: string): Promise<AuditResult>` where `AuditResult = { status: 'GREENFIELD' | 'NEEDS_REDESIGN' | 'HEALTHY_SKIPPED', isHttps: boolean, isMobileResponsive: boolean, latencyMs: number, email?: string, auditNotes: string[] }`.

- [ ] **Step 1: Write failing tests in `tests/auditor.test.ts`**
  - Test 1: Returns `GREENFIELD` when `websiteUrl` is undefined or empty string.
  - Test 2: Audits HTTP site without `<meta name="viewport">`, returns `NEEDS_REDESIGN`, extracts email from HTML.
  - Test 3: Audits modern HTTPS site with mobile viewport and fast latency, returns `HEALTHY_SKIPPED`.
  - Test 4: Handles network timeout / connection refused gracefully with audit note.

- [ ] **Step 2: Run test to verify failure**
  - Run: `npx vitest run tests/auditor.test.ts`
  - Expected: FAIL with module not found.

- [ ] **Step 3: Implement `PresenceAuditor` in `src/ingestion/auditor.ts`**
  - Implement fetch with 5-second `AbortSignal.timeout`, headers, viewport regex check (`/<meta\s+name=["']viewport["']/i`), latency calculation, and email extraction via central `EMAIL_REGEX`.

- [ ] **Step 4: Run test to verify pass**
  - Run: `npx vitest run tests/auditor.test.ts`
  - Expected: PASS with 100% coverage.

- [ ] **Step 5: Commit**
  - Run: `git add src/ingestion/auditor.ts tests/auditor.test.ts && git commit -m "feat(ingestion): implement digital presence auditor for local business websites"`

---

### Task 3: OpenStreetMap Overpass Ingestion Adapter (`src/ingestion/adapters/overpass.ts`)

**Files:**
- Create: `src/ingestion/adapters/overpass.ts`
- Modify: `src/ingestion/index.ts`
- Test: `tests/overpass.test.ts`

**Interfaces:**
- Consumes: `SourceAdapter` from `src/ingestion/adapter.ts`, `PresenceAuditor` from `src/ingestion/auditor.ts`, `LocalOutreachConfig` from `src/config/schema.ts`.
- Produces: `OverpassAdapter implements SourceAdapter` returning `Opportunity[]` with `track: 'local_lead'`.

- [ ] **Step 1: Write failing tests in `tests/overpass.test.ts`**
  - Test 1: Builds valid Overpass QL query across configured cities and amenity/shop categories.
  - Test 2: Ingests OSM nodes with and without websites, calls `PresenceAuditor`, sets `phone` and `address` metadata.
  - Test 3: Filters out `HEALTHY_SKIPPED` businesses to avoid unwanted outreach.
  - Test 4: Handles 429/504 Overpass error responses gracefully by returning empty array and logging warning.

- [ ] **Step 2: Run test to verify failure**
  - Run: `npx vitest run tests/overpass.test.ts`
  - Expected: FAIL with module not found.

- [ ] **Step 3: Implement `OverpassAdapter` in `src/ingestion/adapters/overpass.ts`**
  - Formats QL query, executes fetch against `https://overpass-api.de/api/interpreter`, runs `PresenceAuditor` on discovered entities, and transforms to `Opportunity` list. Export in `src/ingestion/index.ts`.

- [ ] **Step 4: Run test to verify pass**
  - Run: `npx vitest run tests/overpass.test.ts`
  - Expected: PASS with 100% coverage.

- [ ] **Step 5: Commit**
  - Run: `git add src/ingestion/adapters/overpass.ts src/ingestion/index.ts tests/overpass.test.ts && git commit -m "feat(ingestion): add OpenStreetMap Overpass adapter for local business discovery"`

---

### Task 4: AI Cold Pitch Evaluator & Prompts (`src/ai/prompts.ts`, `src/ai/evaluator.ts`)

**Files:**
- Modify: `src/ai/prompts.ts`
- Modify: `src/ai/evaluator.ts`
- Test: `tests/ai.test.ts`

**Interfaces:**
- Produces: `buildLocalColdEmailPrompt(opportunity: Opportunity, profile: UserProfile): string`, `AIEvaluator.evaluate(opp, profile)` handling `track === 'local_lead'`.

- [ ] **Step 1: Write failing tests in `tests/ai.test.ts`**
  - Test 1: `buildLocalColdEmailPrompt` generates prompt requesting `{ score, fitReason, subject, pitch }` referencing the business audit findings.
  - Test 2: `AIEvaluator.evaluate` correctly parses cold email output and sets `proposal` and custom subject line in screening answers / metadata.

- [ ] **Step 2: Run test to verify failure**
  - Run: `npx vitest run tests/ai.test.ts`
  - Expected: FAIL due to missing prompt generator.

- [ ] **Step 3: Implement prompt and evaluator branch**
  - In `src/ai/prompts.ts`: add `buildLocalColdEmailPrompt` with concise, value-oriented cold pitch guidelines.
  - In `src/ai/evaluator.ts`: route `opportunity.track === 'local_lead'` to `buildLocalColdEmailPrompt` and extract `{ subject, pitch }`.

- [ ] **Step 4: Run test to verify pass**
  - Run: `npx vitest run tests/ai.test.ts`
  - Expected: PASS with 100% coverage.

- [ ] **Step 5: Commit**
  - Run: `git add src/ai/prompts.ts src/ai/evaluator.ts tests/ai.test.ts && git commit -m "feat(ai): add cold outreach evaluation and pitch synthesis"`

---

### Task 5: Telegram Bot Action Cards & CAN-SPAM Compliant Mailer Dispatch

**Files:**
- Modify: `src/bot/formatters.ts`
- Modify: `src/bot/keyboards.ts`
- Modify: `src/bot/telegram.ts`
- Modify: `src/execution/mailer.ts`
- Modify: `src/execution/bridge.ts`
- Test: `tests/bot.test.ts`
- Test: `tests/execution.test.ts`

**Interfaces:**
- Consumes: `LocalOutreachConfig` for `maxDailyEmails` and `physicalAddress`.
- Produces: Telegram lead cards with `[🚀 Send Cold Email]`, `[📝 Edit in Web]`, CAN-SPAM footer formatting in `MailerService.sendEmail`.

- [ ] **Step 1: Write failing tests in `tests/bot.test.ts` and `tests/execution.test.ts`**
  - In `tests/bot.test.ts`: test card formatting for `local_lead` with audit notes, email vs phone actions.
  - In `tests/execution.test.ts`: test CAN-SPAM footer inclusion, custom subject line dispatch, and rejection when `maxDailyEmails` quota is reached.

- [ ] **Step 2: Run test to verify failure**
  - Run: `npx vitest run tests/bot.test.ts tests/execution.test.ts`
  - Expected: FAIL due to missing card formatter and rate guard.

- [ ] **Step 3: Implement formatters, keyboard, and MailerService enhancements**
  - In `src/bot/formatters.ts`: add `formatLocalLeadCard`.
  - In `src/bot/keyboards.ts`: add `createLocalLeadKeyboard` with 1-click email or phone action and web edit URL.
  - In `src/execution/mailer.ts`: add CAN-SPAM footer injection and daily quota check via `db.getDailyOutreachCount(today)`.
  - In `src/execution/bridge.ts`: support custom subject line parameter.

- [ ] **Step 4: Run test to verify pass**
  - Run: `npx vitest run tests/bot.test.ts tests/execution.test.ts`
  - Expected: PASS with 100% coverage.

- [ ] **Step 5: Commit**
  - Run: `git add src/bot/formatters.ts src/bot/keyboards.ts src/bot/telegram.ts src/execution/mailer.ts src/execution/bridge.ts tests/bot.test.ts tests/execution.test.ts && git commit -m "feat(bot): add local lead Telegram cards and CAN-SPAM compliant dispatch"`

---

### Task 6: Web UI Excel Grid Integration & Orchestrator Scheduling

**Files:**
- Modify: `src/orchestrator.ts`
- Modify: `src/server/handlers.ts`
- Modify: `web/src/app/excel/page.tsx`
- Modify: `web/src/app/page.tsx`
- Test: `tests/e2e.test.ts`
- Test: `tests/api.test.ts`

**Interfaces:**
- Consumes: All previous tasks.
- Produces: Decoupled 6-hour Overpass poller in `GigPulseOrchestrator`, Web Excel Grid support for `local_lead` filtering and 1-click dispatch.

- [ ] **Step 1: Write failing tests in `tests/e2e.test.ts` and `tests/api.test.ts`**
  - Test orchestrator with `localOutreach.enabled: true` running decoupled batch poller.
  - Test API `/api/opportunities` and `/api/export/csv` returning `local_lead` records and audit notes.

- [ ] **Step 2: Run test to verify failure**
  - Run: `npx vitest run tests/e2e.test.ts tests/api.test.ts`
  - Expected: FAIL due to missing orchestrator wiring.

- [ ] **Step 3: Implement orchestrator batch scheduling & Web UI updates**
  - In `src/orchestrator.ts`: schedule `OverpassAdapter` on decoupled interval timer when `config.localOutreach.enabled` is true.
  - In `web/src/app/excel/page.tsx`: add `local_lead` badge, display phone/address for manual outreach leads, and provide 1-click email dispatch.
  - In `src/server/handlers.ts`: trigger `executionBridge` upon 1-click status update.

- [ ] **Step 4: Run test to verify pass**
  - Run: `npx vitest run tests/e2e.test.ts tests/api.test.ts`
  - Expected: PASS with 100% coverage.

- [ ] **Step 5: Verify entire test suite and production build**
  - Run: `npm test && npx vitest run --coverage && cd web && npm run build`
  - Expected: All tests pass (100% coverage), Next.js builds cleanly with 0 errors.

- [ ] **Step 6: Commit**
  - Run: `git add src/orchestrator.ts src/server/handlers.ts web/src/app/excel/page.tsx web/src/app/page.tsx tests/e2e.test.ts tests/api.test.ts && git commit -m "feat(orchestrator): integrate local outreach scheduling and Web Excel Grid dispatch"`
