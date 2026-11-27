# Task 7 Brief: Next.js Web UI & Dedicated Excel-Style Data Grid

## Objectives
- Initialize Next.js app in `web/` with App Router, TypeScript, Tailwind CSS, and Lucide icons:
  `cd web && npm install next react react-dom lucide-react clsx tailwind-merge`
- Implement Next.js API Route Handlers in `web/src/app/api/`:
  - `GET /api/opportunities`: Queries `DatabaseService.getOpportunities(filter)` returning JSON.
  - `POST /api/opportunities/[id]/status`: Calls `DatabaseService.updateStatus(id, status, notes)`.
  - `GET /api/export/excel`: Exports CSV / Excel stream with full columns: Job Title, Platform, Apply Method, Track, Compensation, Pipeline Status, Applied At, Last Update, Full Proposal, Notes.
  - `GET /api/profile` & `PUT /api/profile`: Profile management using `DatabaseService.getUserProfile` & `saveUserProfile`.
- Implement Frontend Pages in `web/src/app/`:
  1. `/app/page.tsx` (Dashboard Overview): Real-time KPI stats cards (Total Discovered, Applied, Interviews, Won) and live opportunity feed.
  2. `/app/excel/page.tsx` (Dedicated Excel Data Grid):
     - Full-width spreadsheet table using Shadcn-style components.
     - Search filter, platform filter, track toggle (`All`, `Freelance`, `Jobs`).
     - Column sorting (by score, date, compensation).
     - Inline interactive status dropdown.
     - Row click opens Slide-Over Proposal Drawer showing full cover letter and screening Q&A.
     - 1-Click `[📥 Export to Excel / CSV]` button downloading clean `.csv` / `.xlsx`.
  3. `/app/profile/page.tsx`: Visual editor for developer bio, technical skills, and portfolio projects with GitHub repos.
- Write tests in `tests/api.test.ts` using Vitest verifying all API routes and data formatting with 100% test coverage.

## Non-Goals & Rules
- Do NOT dispatch subagents.
- TDD: write failing tests first, verify fail, implement code, verify pass.
- Elite code quality: strict TypeScript, clean component architecture, Shadcn design styling.
- Maintain Vitest with 100% test coverage on API handlers and utilities.
