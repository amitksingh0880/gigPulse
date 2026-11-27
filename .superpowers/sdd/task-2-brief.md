# Task 2 Brief: Core Data Types & SQLite Storage Layer

## Objectives
- Implement TypeScript types in `src/types/index.ts`:
  - `Opportunity`: `id`, `sourceId`, `platform`, `track` ('freelance' | 'job'), `title`, `company`, `description`, `compensation`, `url`, `applyMethod` ('direct_email' | 'web_form' | 'marketplace_bid'), `postedAt`, `metadata`
  - `Evaluation`: `opportunityId`, `score`, `fitReason`, `proposalText`, `screeningAnswersJson`, `status` ('DISCOVERED' | 'ALERTED' | 'APPLIED' | 'INTERVIEWING' | 'WON' | 'CLOSED')
  - `UserProfile`: `skills`, `resumeSummary`, `projects` (title, description, url, github, techStack), `preferredTech`, `minBudget`, `targetCompensation`
  - `OpportunityWithEval`: combined view for UI and dispatch
- Implement `src/db/schema.sql` with tables:
  - `opportunities` (id PRIMARY KEY, source_id, platform, track, title, company, description, compensation, url, apply_method, posted_at, created_at, UNIQUE(source_id, platform))
  - `evaluations` (opportunity_id PRIMARY KEY, score, fit_reason, proposal_text, screening_answers, status, created_at, updated_at, notes)
  - `user_profile` (id PRIMARY KEY, data_json, updated_at)
  - `quota_tracking` (id PRIMARY KEY, platform, month_year, bids_used, monthly_limit, UNIQUE(platform, month_year))
- Implement `src/db/database.ts` using `better-sqlite3`:
  - `DatabaseService` class accepting `dbPath` (or `':memory:'` for tests).
  - WAL mode enabled.
  - Generic query and CRUD methods: `init()`, `isOpportunitySeen(sourceId, platform)`, `saveOpportunity(opp)`, `saveEvaluation(eval)`, `getOpportunities(filter?)`, `updateStatus(id, status, notes?)`, `checkAndUpdateQuota(platform, limit)`.
- Write `tests/db.test.ts` covering deduplication, CRUD, status updates, and quota caps.
- Run tests and ensure all pass.

## Non-Goals & Rules
- Do NOT dispatch subagents.
- TDD: write failing test, verify fail, implement code, verify pass.
- Maintain Vitest with 100% test coverage across all methods, error handling, and branches.
- Minimize code duplication using generic CRUD helper patterns.
