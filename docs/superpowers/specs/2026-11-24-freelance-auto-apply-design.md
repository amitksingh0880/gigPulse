# Design Document: Generic Opportunity Discovery & 1-Click Application Dispatcher (Freelance + Jobs)

**Date:** 2026-11-24  
**Status:** Approved  
**Target Architecture:** Approach 3 — Pluggable Multi-Track Monitor with 1-Click Dispatch & Local Web UI

---

## 1. Intent & Extensibility Vision

Whether pursuing freelance client projects or full-time remote engineering jobs, applicants face the same core challenge: extreme competition and proposal fatigue. Early, high-quality, customized applications submitted within minutes of posting achieve 5x–10x higher interview rates.

To ensure this application scales across use cases without requiring core rewrites, the entire system is architected as a **Domain-Agnostic, Pluggable Opportunity Engine**:
- **Track 1 (Freelance Projects):** Scrapes freelance feeds, evaluates project requirements, synthesizes project bids/milestones, and triggers 1-click proposals.
- **Track 2 (Full-Time / Contract Jobs):** Uses the exact same pipeline to ingest job boards (e.g. LinkedIn, Greenhouse, Indeed, Lever), evaluates candidate-role alignment, generates tailored resumes/cover letters, and prepares direct job applications with **zero core engine modifications**.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Real-Time Detection:** Ingest new job postings across configured sources within 60 seconds of posting.
- **Intelligent Qualification:** Filter out low-budget, low-match, spam, or scam projects using LLM scoring (>70% threshold).
- **Contextual Proposal Generation:** Generate client-focused, concise proposals referencing the client's actual pain points, suggesting technical architecture/tech stack, and answering screening questions.
- **Free & Lightweight Operations:** Run smoothly on free-tier infrastructure (local desktop runner or $5 VPS) using Telegram Bot API and low-cost LLM APIs (Gemini 1.5/2.0 Flash or OpenAI gpt-4o-mini).
- **1-Click Telegram Control:** Deliver cards with inline action buttons (`[🚀 1-Click Apply]`, `[📋 Copy Proposal]`, `[❌ Dismiss]`).

### Non-Goals
- **Blind Mass-Bidding:** We do NOT support blasting identical, generic spam proposals across hundreds of irrelevant jobs.
- **Replacing Client Communication:** Once an interview is scheduled or the client replies, human-to-human communication takes over.
- **Multi-Tenant SaaS (Initial Scope):** This is designed as a self-hosted single-user tool for the freelancer/developer.

### Anti-Goals
- **Account Ban Risk:** Never execute headless browser actions that trigger platform anti-bot measures (Cloudflare Turnstile, perimeter defense, CAPTCHA traps) without user-in-the-loop safeguards.
- **Connects / Credit Waste:** Never spend paid bidding tokens automatically without explicit human confirmation.

---

## 3. Constraints & Platform Selection (Zero-Cost & Free-Tier Rules)

- **Guiding Principle:** The user must never be charged for bidding or applying. The system utilizes 100% free platforms combined with the free monthly allowance tiers of commercial marketplaces.
- **Category 1: Unlimited Free Channels (Uncapped Volume)**
  1. **RemoteOK:** Free direct web application and direct email links.
  2. **We Work Remotely (WWR):** Free direct application to hiring teams.
  3. **Hacker News ("Who is Hiring?"):** Free direct contact with startup founders and CTOs.
  4. **Freelancermap:** Free direct client messaging with 0% commission.
  5. **Remotive:** Free direct contract applications.
  6. **Hubstaff Talent:** 100% free contractor marketplace (no bidding fee, no commission).
  7. **Contra:** 0% commission modern freelance contract network.
  8. **Reddit (`r/forhire` & `r/freelance_forhire`):** Free direct messaging and direct email outreach.
- **Category 2: Free-Tier Marketplaces (Strict Quota Tracking)**
  9. **Freelancer.com:** Free tier (6–8 free monthly bids).
  10. **Guru:** Free tier (10 free monthly bids).
  11. **PeoplePerHour:** Free tier (15 free proposal credits monthly).
  12. **Upwork:** Monthly free connects allowance.
  - **Quota Guardrail:** The SQLite database tracks `free_tier_used_this_month` for each platform. Alerts for Category 2 platforms are restricted to top-tier matches (Score >= 88%), and automatically pause once the free monthly limit is reached to guarantee zero spend.

---

## 4. Approaches Considered & Trade-Offs

### Approach 1: Fully Autonomous Headless Daemon (Playwright + Stealth)
- *Description:* Autonomous headless browser logging into Upwork/Freelancer and clicking submit without human review.
- *Trade-offs:* High risk of account bans, IP blacklisting, CAPTCHA failures, and wasted Connects on hallucinated proposals.
- *Verdict:* **Rejected** due to catastrophic account loss risk.

### Approach 2: Browser Extension Co-Pilot (Client-Side Only)
- *Description:* A Chrome extension that injects AI proposals when browsing jobs manually.
- *Trade-offs:* Zero ban risk, but requires the user to sit at their computer and manually refresh job boards. Misses jobs posted while away or asleep.
- *Verdict:* **Rejected** because it does not solve 24/7 continuous discovery.

### Approach 3: Event-Driven Monitor with 1-Click Telegram Dispatcher (Selected)
- *Description:* Continuous background worker ingesting feeds, evaluating fit via LLM, drafting tailored bids, and pushing actionable alert cards to Telegram with instant 1-click execution.
- *Trade-offs:* Automates 98% of the workload (discovery, screening, writing) 24/7 while eliminating ban risk and preserving full human control.
- *Verdict:* **Selected by user.**

---

## 5. Detailed Architecture & Components

```
+-------------------------------------------------------------+
|                 1. Ingestion Engine                         |
|  - Free Channels: RemoteOK, WWR, Hacker News, Freelancermap |
|  - Poller runs every 60 seconds (AsyncIO / APScheduler)     |
+------------------------------+------------------------------+
                               | (New raw job items)
                               v
+-------------------------------------------------------------+
|                 2. Deduplication & Cache                    |
|  - SQLite database storing hash(job_id, platform)           |
|  - Skips already evaluated or applied listings              |
+------------------------------+------------------------------+
                               | (Unseen jobs)
                               v
+-------------------------------------------------------------+
|              3. Intelligence & Proposal Synthesizer         |
|  - Evaluates fit against developer profile (JSON schema)    |
|  - If Score < 70%: Logs and drops                           |
|  - If Score >= 70%: LLM generates tailored cover letter,    |
|    suggested timeline, milestones, & screening Q&A          |
+------------------------------+------------------------------+
                               | (Scored job + generated bid)
                               v
+-------------------------------------------------------------+
|                 4. Telegram Bot Dispatcher                  |
|  - Formats rich HTML Telegram message with preview          |
|  - Inline keyboard: [🚀 1-Click Apply] [📋 Copy] [❌ Pass]   |
|  - Sends instant push alert to developer's smartphone       |
+------------------------------+------------------------------+
                               | (User taps button on phone)
                               v
+-------------------------------------------------------------+
|                 5. Execution Bridge                         |
|  - Direct Email Jobs (e.g. HN / Founders): Generates 1-tap  |
|    mailto: link pre-filled with subject and tailored body   |
|  - Direct Web Forms (e.g. RemoteOK, WWR, Freelancermap):    |
|    Launches application URL with cover letter copied        |
+-------------------------------------------------------------+
```

### Component Specifications (TypeScript / Node.js Architecture)

#### A. Pluggable Ingestion Engine (`SourceAdapter` Interface)
- **Runtime:** Node.js (v20+) or Bun with TypeScript.
- **Generic Adapter Interface:** Any opportunity feed (freelance platform or full-time employment job board) implements a uniform interface:
  ```typescript
  export interface Opportunity {
    id: string;
    platform: string;
    track: 'freelance' | 'job'; // Enables dual-track operation
    title: string;
    company: string;
    description: string;
    compensation: string; // e.g., "$5,000 fixed" or "$140,000 - $160,000 / yr"
    url: string;
    applyMethod: 'direct_email' | 'web_form' | 'marketplace_bid';
    postedAt: Date;
    metadata?: Record<string, unknown>;
  }

  export interface SourceAdapter {
    readonly name: string;
    readonly track: 'freelance' | 'job';
    poll(): Promise<Opportunity[]>;
  }
  ```
- **Extensibility:** Adding a new freelance site or job board (e.g., LinkedIn, Greenhouse, Indeed, RemoteOK) is as simple as adding a single ~30-line adapter file implementing `SourceAdapter`. The core ingestion loop discovers and polls all registered adapters automatically.
- **Interval:** Polling frequency every 60 seconds with jitter (±10s) using `node-cron`.

#### B. Storage Layer (SQLite via `better-sqlite3`)
- **Library:** `better-sqlite3` (synchronous, ultra-low latency).
Tables:
- `opportunities`: `id`, `platform`, `track` (`freelance` / `job`), `source_id`, `title`, `company`, `description`, `compensation`, `url`, `apply_method`, `posted_at`, `created_at`
- `evaluations`: `opportunity_id`, `score`, `fit_reason`, `proposal_text`, `screening_answers_json`, `status` (`DISCOVERED`, `ALERTED`, `APPLIED`, `INTERVIEWING`, `WON`, `CLOSED`)
- `user_profile`: developer skills, resume summary, past projects, case studies, preferred tech stacks, target compensation.
- `quota_tracking`: `platform`, `month_year`, `bids_used`, `monthly_limit`.

#### C. Configurable LLM Engine (Prompting, Grounding & Zero-Code Swapping)
- **Zero-Code Backend Config:** Built against the standardized OpenAI-compatible API protocol. Switching between **Google Gemini (via OpenAI compatibility endpoint), OpenAI GPT-4o-mini, Groq, Anthropic, or local Ollama (Llama 3 / Mistral)** is handled purely via `config.yaml` / `.env` without modifying a single line of code:
  ```yaml
  llm:
    provider: "custom" # gemini | openai | groq | ollama
    base_url: "https://generativelanguage.googleapis.com/v1beta/openai/" # or http://localhost:11434/v1 for Ollama
    api_key: "${LLM_API_KEY}"
    model: "gemini-2.0-flash" # or llama3.1, gpt-4o-mini
    temperature: 0.3
  ```
- **Portfolio & Proof-of-Work Grounding:**
  - Pulls developer accomplishments from `profile.json` (past client projects, live URLs, GitHub repositories, specialized domain expertise).
  - The synthesizer prompts the LLM to select and cite the single most relevant case study/project rather than producing generic cover letters.
- **Scam & Red-Flag Filtering:**
  - Automatically screens out postings with budgets below minimum thresholds, "equity-only", "unpaid test project", or external scam indicators (e.g. asking for off-platform communication in the description).

#### D. Telegram Bot & Notification Control
- **Framework:** `grammY` (the premier TypeScript framework for Telegram Bots; fully type-safe, built-in session storage, and keyboard builders).
- **Quiet Hours & Schedule:**
  - Configurable quiet window (e.g., `23:00 - 07:00`). Non-urgent opportunities are held in SQLite and delivered as a clean "Morning Digest" at 07:00, while jobs with budgets exceeding an urgent threshold can optionally trigger high-priority alerts.
- **Message Format:**
  ```html
  🎯 <b>New High-Match Job (Score: 92%)</b>
  <b>Title:</b> Full-Stack Web App with AI Integration
  <b>Platform:</b> RemoteOK | <b>Budget:</b> $5,000 Fixed
  <b>Key Requirements:</b> Python/FastAPI, Next.js, OpenAI API

  <b>Proposed Solution:</b>
  <i>"Hi! For the real-time AI integration, I'd suggest streaming completions via SSE into your Next.js app to keep latency minimal. I recently built a similar architecture here: github.com/your-repo..."</i>

  [🚀 1-Click Apply / Send]  [📋 Copy Text]  [❌ Dismiss]
  ```
- **Application Tracking & CRM Lite Commands:**
  - `/stats`: Displays metrics (total jobs scraped, evaluated, applied, response rate).
  - `/history`: Displays recent applications and their current status.
  - `/status <job_id> <interviewing | offer | rejected>`: Updates tracking state in SQLite.

#### E. Execution Bridge & Email Dispatch
- **Direct Email Leads (e.g. Hacker News, Founder Direct Posts):**
  - Configured with optional SMTP / Gmail App Password.
  - Tapping `[🚀 Send Pitch Now]` directly sends the customized pitch email from your address without having to open an email client, logging the dispatch in SQLite.
- **Web Applications & Marketplace Portals (e.g. RemoteOK, WWR, Freelancermap, Freelancer):**
  - Tapping `[🚀 1-Click Apply]` launches the direct application link with the tailored cover letter, milestones, and portfolio links staged on your clipboard ready for instant pasting and review.

#### F. Local Web UI Dashboard & Full-Data Excel Grid
- **Tech Stack:** Modern local web app (React + Vite + Tailwind CSS / Shadcn UI components served on `http://localhost:3000` backed by a fast Express/Fastify API connected to SQLite).
- **Core Views:**
  1. **Live Feed & Match Review:** Stream of incoming opportunities, match score badges, and a side-by-side proposal editor.
  2. **Profile & Portfolio Manager:** Visual form to manage developer bio, skills, past projects, GitHub URLs, and minimum budget without editing JSON.
  3. **The "Excel-View" Application Data Grid (Full Audit Log):**
     - A full-featured spreadsheet-style table displaying exhaustive application history:
       - **What was applied:** Job Title, direct job URL, target client.
       - **Platform:** RemoteOK, WWR, Hacker News, Freelancermap, Freelancer, etc.
       - **How applied:** Channel type (`Direct Email (SMTP)`, `Web Portal`, `Marketplace Bidding`).
       - **For what:** Required tech stack and key problem statement.
       - **For how much:** Client's original budget vs. developer's quoted rate/milestone.
       - **Which step:** Real-time pipeline status (`Scraped` → `Drafted` → `Applied` → `Interviewing` → `Won` → `Closed`).
       - **Timestamps & Updates:** Submission date/time, last status update, client response notes.
       - **Full Proposal Drawer:** Slide-over modal to inspect or edit the exact proposal sent.
     - **Spreadsheet Capabilities:** Column sorting, multi-attribute filtering, search, inline status dropdown updates, and **1-Click Export to Excel (.xlsx / .csv)**.

---

## 6. Execution Boundary & User Decisions

Following user confirmation, the system enforces the **Zero-Spend Free-Tier** and **Quick Visual Review** model:

1. **Free-Tier Ingestion & Quota Management:**
   - **Unlimited Free Platforms:** RemoteOK, WWR, Hacker News, Freelancermap, Hubstaff Talent, Contra, Remotive, and Reddit run without limits.
   - **Free-Tier Quota Platforms:** Freelancer.com (free monthly bids), Guru (10 free bids/mo), PeoplePerHour (15 free credits/mo), and Upwork (free monthly connects).
   - **Strict Quota Cap:** The system records each applied bid against that platform's monthly free quota. Once the free tier allowance is exhausted, that platform's alerts automatically pause until the monthly refresh date, ensuring zero money is ever spent on bidding.

2. **Assisted Pre-Fill & Direct Outreach Workflow:**
   - **For Direct Founder/Client Email (e.g. Hacker News, direct listings):** Tapping `[🚀 1-Click Apply]` on Telegram opens a pre-composed `mailto:` draft with the recipient email, tailored subject line, and generated pitch ready in your email client. You give it a 2-second visual review and hit send.
   - **For Web Application Forms & Marketplace Portals (e.g. RemoteOK, WWR, Freelancermap, Freelancer.com, Upwork):** Tapping `[🚀 1-Click Apply]` launches the direct application/proposal link in your browser with your customized cover letter, portfolio highlights, and milestone answers automatically staged on your clipboard (or pre-filled via local helper) for instantaneous pasting and submission.
   - **Benefits:**
     - 100% free: Zero spend on Connects or tokens.
     - 100% ban-proof: No automated headless bots triggering anti-bot walls.
     - Maximum conversion: Direct founder and client outreach combined with high-value free monthly marketplace bids.

---

## 7. What Is Left to the Builder

The builder can make standard technical implementation decisions regarding:
- Exact choice of TypeScript package manager (`pnpm` or `npm`).
- Exact prompt wording variations for proposal tone (e.g., Casual vs Technical).
- Local logging configuration (e.g., `pino` or standard structured logger) and configuration file layout (`config.yaml` / `.env`).
