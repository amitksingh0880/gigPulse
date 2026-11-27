# Design Document: Local Business Cold Outreach Engine for GigPulse

- **Date**: 2026-11-27
- **Topic**: Local Business Discovery, Digital Presence Auditing, AI Cold Pitch Synthesis, and 1-Click Outreach
- **Status**: Approved (Pending Plan)
- **Author**: Antigravity & User

---

## 1. Intent & Context

GigPulse currently aggregates remote freelance and employment opportunities across developer job boards (RemoteOK, WeWorkRemotely, HackerNews, RSS) and dispatches proposals.

This feature expands GigPulse into high-margin **local agency lead generation**:
1. Discovering local businesses (e.g., medical clinics, law offices, home service contractors, restaurants, retail shops) in targeted geographic regions.
2. Auditing their digital presence to detect high-value opportunities:
   - **Greenfield**: Business has no website or online presence at all.
   - **Modernization**: Business website exists but is outdated, non-responsive (no mobile viewport), insecure (HTTP only), or slow.
3. Automatically sourcing contact emails using OpenStreetMap metadata and web scraping.
4. Using LLMs to synthesize non-generic, hyper-personalized cold outreach emails referencing the specific business name, location, and detected issues.
5. Delivering interactive 1-click Telegram action cards (`[🚀 Send Email]`, `[📝 Draft/Edit]`, `[Archive]`) and displaying leads in the Next.js Excel Data Grid.
6. Dispatching approved cold emails via Nodemailer with strict daily rate limits and CAN-SPAM compliant opt-out footers.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **$0 API Cost**: Leverage the free OpenStreetMap Overpass API for querying local business nodes/ways by city and categories.
- **Autonomous Digital Presence Auditing**: Perform lightweight HTTP inspection (HTTPS redirect, mobile viewport `<meta name="viewport">`, response status/latency) without heavy headless browser requirements.
- **Dual-Path Lead Ingestion (User Decision A)**:
  - If email extracted: Generate customized pitch email, enable 1-click dispatch (`[🚀 Send Email]`), and track in pipeline.
  - If no email found: Keep lead, store physical address & phone number, label status in Excel Grid as `"Requires Manual / Phone Outreach"`.
- **Customized Value-First Pitch**: AI synthesis of tailored subject line and concise email pitch directly addressing the business's specific gap (e.g., "noticed mobile visitors can't easily book appointments on your site").
- **1-Click Dispatch & Strict Rate Guards**: Telegram inline cards with 1-click send, enforced daily email limits (e.g., 20/day) to safeguard domain reputation, and CAN-SPAM opt-out footer.
- **Decoupled 6-Hour Batch Polling**: Overpass and web presence audits run on a decoupled low-frequency timer (default: every 6 hours) so they never block or delay the 60-second remote job board loop.
- **Next.js Excel Data Grid Support**: Filter and view `local_lead` opportunities with audit notes, contact info, and status in `/excel` and `/`.
- **100% Test Coverage**: Maintain 100% statement and line coverage with strict TypeScript (zero `any`).

### Non-Goals
- Automated mass spamming (blasting hundreds of unqualified emails daily without human review). Every cold email goes through the Telegram 1-click approval gate by default.
- Paid scraping proxy network or Google Maps paid API integrations (maintaining $0 operating cost).
- Heavy headless browser rendering (Puppeteer/Playwright) inside the poller daemon.

### Anti-Goals
- Never scrape businesses that explicitly opt out or have no public business contact.
- Never send cold emails without a physical business address and 1-click unsubscribe/opt-out instructions.
- Never violate Overpass API rate limits (implement exponential backoff, polite request headers, and 6-hour polling intervals).

---

## 3. Architecture & Resolved Decisions

### Decision Summary
1. **Lead Sourcing & Missing Emails (User Approved A)**:
   - When a website exists, `PresenceAuditor` scrapes the homepage and `/contact` page using `EMAIL_REGEX`.
   - When no email is found (typical for pure greenfield leads on OSM), the lead is saved with phone and street address, and marked `MANUAL_OUTREACH` in the database and Excel Grid.
2. **Batch Scheduling**:
   - `OverpassAdapter` runs on a decoupled `intervalMs: 21_600_000` (6 hours) or manual trigger, preventing Overpass rate limits and preserving 60s speed for job feeds.
3. **Subject Line & Proposal Data Model**:
   - `evaluations.proposal_text` stores the email pitch, and `metadata` / `evaluations.notes` stores the custom subject line and audit notes (e.g., `{"subject": "...", "audit": [...]}`). `ExecutionBridge.executeDirectEmail` reads custom subject when present.
4. **Telegram `[📝 Edit Draft]`**:
   - Telegram action card provides a deep-link button opening the Web UI (`http://localhost:3000/excel?id=${id}&edit=true`) for fast in-browser editing, keeping Telegram bot stateless and reliable.
5. **Web UI Dispatch Trigger**:
   - `src/server/handlers.ts` executes approved dispatches via `ExecutionBridge` directly when status is changed to `APPLIED` via `/api/opportunities/[id]/status`.

---

## 4. Subsystem Specifications

### 4.1 Configuration Schema Extension (`src/config/schema.ts`)
```typescript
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
```

### 4.2 Ingestion: `OverpassAdapter` (`src/ingestion/adapters/overpass.ts`)
- Queries Overpass API endpoint (`https://overpass-api.de/api/interpreter`).
- Builds QL queries across configured cities and categories.
- Extracts `name`, `phone`, `website`, `email`, `addr:city`, `addr:street`.
- Passes raw elements to `PresenceAuditor`.

### 4.3 Digital Presence Auditor (`src/ingestion/auditor.ts`)
- If no website:
  - Tags: `['local-lead', 'greenfield', category, city]`.
  - Audit note: "No active website registered on OpenStreetMap or local directories."
  - If phone present: `metadata.phone = phone`.
- If website exists:
  - Fetches homepage with 5s timeout and polite user agent.
  - Checks:
    1. HTTPS vs HTTP.
    2. Mobile responsiveness: checks `<meta name="viewport"`.
    3. Latency: response time in ms.
    4. Extracts email via `EMAIL_REGEX` from page HTML or `/contact`.
  - If responsive, HTTPS, and fast, opportunity is marked `HEALTHY_SKIPPED` to save quota.
  - If non-responsive or insecure, labeled `NEEDS_REDESIGN` with detailed notes.

### 4.4 AI Cold Pitch Evaluation (`src/ai/prompts.ts`)
- `buildLocalColdEmailPrompt`:
  - Input: Business name, category, city, audit findings (`hasWebsite`, `isMobileResponsive`, `isHttps`, `latencyMs`), candidate portfolio.
  - Output: Structured JSON containing `score`, `fitReason`, `subject`, and `pitch`.

### 4.5 Execution Bridge & CAN-SPAM Compliance (`src/execution/mailer.ts`)
- Enforces `maxDailyEmails` check in SQLite (`db.getDailyOutreachCount(date)`).
- Appends CAN-SPAM opt-out footer with sender name and physical address.

### 4.6 Telegram Bot & Web UI Integration
- **Telegram Card**:
  - If email present: Shows audit findings and `[🚀 Send Cold Email]` + `[📝 Edit in Web]` + `[📦 Archive]`.
  - If no email: Shows `📞 Manual Phone Lead: ${phone}` with `[📞 Call/Manual Done]` + `[📦 Archive]`.
- **Web UI Excel Grid**:
  - Adds filter for `Track: local_lead`.
  - Displays audit badges (`No Website`, `No Mobile Viewport`, `HTTP Only`).
  - Allows 1-click dispatch directly from table row.

---

## 5. Test & Quality Strategy
- **100% Test Coverage**: New unit tests for `OverpassAdapter`, `PresenceAuditor`, `buildLocalColdEmailPrompt`, and `MailerService` daily rate limits.
- **Strict TypeScript**: 0 `any` types throughout.
- **Mocked HTTP & Overpass**: All tests mock Overpass responses, website fetches, and SMTP transports.
