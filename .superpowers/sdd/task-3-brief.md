# Task 3 Brief: Pluggable Ingestion Engine & Free Adapters

## Objectives
- Install `rss-parser` and `@types/rss-parser`:
  `npm install rss-parser` and `npm install -D @types/rss-parser`
- Define `SourceAdapter` interface in `src/ingestion/adapter.ts`:
  ```typescript
  import { Opportunity } from '../types/index.js';

  export interface SourceAdapter {
    readonly name: string;
    readonly track: 'freelance' | 'job';
    poll(): Promise<Opportunity[]>;
  }
  ```
- Implement 3 initial 100% free adapters:
  1. `RemoteOKAdapter` (`src/ingestion/adapters/remoteok.ts`):
     - Fetches from `https://remoteok.com/api` (public JSON API with custom User-Agent).
     - Maps items to generic `Opportunity` with `track: 'freelance' | 'job'`, `applyMethod: 'web_form'`.
  2. `WeWorkRemotelyAdapter` (`src/ingestion/adapters/weworkremotely.ts`):
     - Uses `rss-parser` to parse WeWorkRemotely RSS feeds (e.g. `https://weworkremotely.com/categories/remote-programming-jobs.rss`).
     - Maps to `Opportunity`.
  3. `HackerNewsAdapter` (`src/ingestion/adapters/hackernews.ts`):
     - Fetches monthly "Who is Hiring?" thread via Hacker News Firebase API / Algolia API.
     - Parses comments for email addresses and developer roles; maps to `applyMethod: 'direct_email'`.
- Implement `PollerEngine` (`src/ingestion/poller.ts`):
  - `registerAdapter(adapter: SourceAdapter): void`
  - `pollAll(db?: DatabaseService): Promise<Opportunity[]>` (filters out already seen opportunities, saves new ones to DB).
  - Handles jitter, network errors, malformed feeds gracefully without crashing the loop.
- Write unit & mock tests in `tests/ingestion.test.ts` using Vitest with 100% test coverage (mocking HTTP/RSS requests using `vi.spyOn` or `vi.fn()`).
- Verify all tests pass: `npx vitest run tests/ingestion.test.ts`.

## Non-Goals & Rules
- Do NOT dispatch subagents.
- TDD: write failing tests first, verify fail, implement code, verify pass.
- Maintain Vitest with 100% test coverage across all adapters and poller branches.
