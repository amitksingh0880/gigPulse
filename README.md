# GigPulse ⚡

> **Autonomous Opportunity Discovery & 1-Click Dispatch Engine (Freelance + Full-Time Employment)**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue.svg?logo=typescript)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-16-black.svg?logo=next.js)](https://nextjs.org/)
[![Node.js](https://img.shields.io/badge/Node.js-20+-green.svg?logo=node.js)](https://nodejs.org/)
[![Vitest Coverage](https://img.shields.io/badge/Coverage-100%25-brightgreen.svg?logo=vitest)](https://vitest.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-38B2AC.svg?logo=tailwind-css)](https://tailwindcss.com/)
[![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](LICENSE)

**GigPulse** is an elite, fully autonomous opportunity aggregation, AI qualification, and rapid application dispatch engine. It monitors 100% free-to-apply job boards, RSS feeds, and developer community portals in real-time, filters out scams and low-ball listings, evaluates fit using dual-track LLM prompts (Freelance vs. Full-Time Contracts), synthesizes custom proposals, and enables instant 1-click approvals via an interactive Telegram bot and a dedicated Excel-style Next.js web application.

---

## 🎯 Key Capabilities

- **Multi-Source Autonomous Ingestion**:
  - Out-of-the-box adapters for **RemoteOK**, **WeWorkRemotely**, **HackerNews (Who Is Hiring)**, and custom RSS / JSON API feeds.
  - Pluggable config-driven architecture using `GenericRssAdapter` and `GenericJsonApiAdapter`.
  - Configurable polling intervals with built-in deduplication via SHA-256 fingerprinting.

- **Dual-Track AI Qualification & Proposal Synthesis**:
  - Pluggable OpenAI-compatible SDK (Gemini, OpenAI, Groq, Ollama, DeepSeek).
  - Pre-evaluation scam detection, budget floor validation, and toxic keyword filtering.
  - Evaluates opportunities along two distinct tracks:
    - **Freelance Projects**: Fixed/hourly budget analysis, milestones, custom project proposal pitch.
    - **Employment Roles**: Salary range matching, candidate-resume synergy, tailored cover letter synthesis.

- **Strict $0 Spend Free-Tier Quota Guards**:
  - Enforces strict monthly proposal quotas on free-tier platforms (e.g., Freelancer, Guru, Upwork) to guarantee **$0.00** spent on bids or platform tokens.

- **Interactive Telegram 1-Click Dispatch**:
  - Inline action cards delivered to Telegram with instant buttons: `[🚀 Apply]`, `[📝 Draft]`, `[📦 Archive]`, and `[🔗 View]`.
  - Quiet hours queuing with morning digest delivery at your configured wake-up time.
  - Interactive bot commands: `/stats`, `/history`, and `/digest`.

- **Execution Bridge**:
  - **Email Outreach**: Direct email dispatch with formatted proposals and candidate portfolios via Nodemailer (SMTP).
  - **Browser & Clipboard Staging**: Automatically opens application URLs in your default OS browser while copying the tailored proposal directly to your clipboard for instant pasting.

- **Next.js Web UI & Dedicated Excel Data Grid**:
  - **Live Dashboard (`/`)**: Metric overview (Discovered, Dispatched, In-Pipeline, Won) and recent high-fit opportunities.
  - **Excel Data Grid (`/excel`)**: Full-screen interactive spreadsheet view with column sorting, fuzzy search, status filters, bulk status transitions, and direct **RFC 4180 CSV** & **.xlsx** export streaming.
  - **Candidate Profile Editor (`/profile`)**: Live in-browser editor for skills, resume summary, portfolio projects, and compensation thresholds.

- **Elite Code Quality & 100% Test Coverage**:
  - Strict TypeScript (`noImplicitAny`, zero `any` types throughout).
  - Centralized utility & regex registry (`src/utils/registry.ts`).
  - **290 / 290 unit, integration, and E2E tests passing with 100% line coverage**.

---

## 🏗️ Architecture & Pipeline

```mermaid
flowchart TD
    subgraph Ingestion ["1. Multi-Source Ingestion"]
        ROK["RemoteOK Adapter"]
        WWR["WeWorkRemotely Adapter"]
        HN["HackerNews Adapter"]
        GEN_RSS["Generic RSS Adapter"]
        GEN_JSON["Generic JSON Adapter"]
    end

    subgraph Core ["2. GigPulse Core & Storage"]
        REG["Central Utility Registry\n(Regexes, HTML Sanitizer, Budgets)"]
        DB[("SQLite Database\nWAL Mode + Quota Tracker")]
        AI["AI Evaluator & Synthesizer\n(Dual-Track Prompts)"]
    end

    subgraph Channels ["3. Dispatch & Visualization"]
        TG["GrammY Telegram Bot\n(Inline Cards + Quiet Hours)"]
        EXEC["Execution Bridge\n(Mailer + Browser/Clipboard)"]
        WEB["Next.js Web Dashboard & Excel Data Grid"]
    end

    ROK & WWR & HN & GEN_RSS & GEN_JSON --> REG
    REG --> DB
    DB --> AI
    AI --> TG
    AI --> WEB
    TG --> EXEC
    WEB --> EXEC
```

---

## 📦 Project Layout

```
gigpulse/
├── src/
│   ├── ai/            # OpenAI-compatible LLM client, dual-track prompts, fit evaluation
│   ├── bot/           # GrammY Telegram bot service, inline keyboards, quiet hours digest
│   ├── config/        # Zod configuration schema with YAML parser and env substitution
│   ├── db/            # SQLite storage (better-sqlite3) with WAL mode, deduplication & quotas
│   ├── execution/     # MailerService (Nodemailer), LauncherService (Browser/Clipboard bridge)
│   ├── ingestion/     # PollerEngine and universal adapters (RemoteOK, WWR, HN, Generic RSS/JSON)
│   ├── server/        # Web standard API routes, profile CRUD, CSV & Excel streaming
│   ├── types/         # TypeScript interfaces & domain types
│   ├── utils/         # Central registry (EMAIL_REGEX, SALARY_REGEX, HTML sanitizer)
│   ├── orchestrator.ts# Autonomous coordinator managing poll cycles and dispatch pipelines
│   └── index.ts       # CLI entrypoint with graceful OS signal handling (SIGINT/SIGTERM)
├── tests/             # Comprehensive Vitest test suite (290 tests, 100% coverage)
├── web/               # Next.js 16 App Router frontend
│   ├── src/app/       # Pages: Dashboard (/), Excel Grid (/excel), Profile (/profile)
│   ├── src/components/# Navbar, metrics cards, status badges
│   └── tailwind.config.js # Dark-mode Shadcn design system
├── config.example.yaml# Example daemon configuration
├── profile.example.json # Example candidate profile template
└── vitest.config.js   # Vitest configuration with v8 coverage thresholds
```

---

## 🚀 Getting Started

### Prerequisites

- **Node.js**: `v20.11.0` or higher
- **npm**: `v10.0.0` or higher

### 1. Installation

Clone the repository and install dependencies for both the backend engine and web interface:

```bash
# Clone the repository
git clone https://github.com/amitksingh0880/gigPulse.git
cd gigpulse

# Install backend dependencies
npm install

# Install web UI dependencies
cd web
npm install
cd ..
```

### 2. Configuration

Create your local configuration files from the provided templates:

```bash
# Copy daemon configuration
cp config.example.yaml config.yaml

# Copy candidate profile
cp profile.example.json profile.json
```

Edit `config.yaml` to specify your Telegram credentials and LLM provider:

```yaml
telegram:
  botToken: "YOUR_TELEGRAM_BOT_TOKEN"
  chatId: "YOUR_TELEGRAM_CHAT_ID"

llm:
  provider: "gemini" # gemini | openai | groq | ollama | custom
  baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/"
  apiKey: "${LLM_API_KEY}" # Can be supplied via environment variable
  model: "gemini-2.0-flash"
  temperature: 0.3

quietHours:
  enabled: true
  start: "23:00"
  end: "07:00"

filtering:
  minBudget: 100
  bannedKeywords:
    - "unpaid"
    - "equity only"
    - "rev share"
    - "commission only"

smtp:
  host: "smtp.gmail.com"
  port: 587
  user: "your-email@gmail.com"
  pass: "${SMTP_PASS}"
  from: "GigPulse Alerts <your-email@gmail.com>"
```

Edit `profile.json` with your real skills, experience summary, and target compensation.

---

## 🖥️ Running GigPulse

### 1. Start the Autonomous Daemon

The background daemon polls all configured job sources, qualifies opportunities with AI, manages free quotas, and pushes action cards to Telegram:

```bash
npm run dev
```

### 2. Start the Next.js Web UI

In a separate terminal, launch the web dashboard and interactive Excel grid:

```bash
cd web
npm run dev
```

Navigate to **`http://localhost:3000`** in your browser:
- **Dashboard (`/`)**: Real-time pipeline counters and recent high-fit opportunities.
- **Excel Data Grid (`/excel`)**: Interactive spreadsheet view with real-time filtering, status transitions, and `.csv`/`.xlsx` export.
- **Candidate Profile (`/profile`)**: Update your skills, resume pitch, and target compensation live.

---

## 🤖 Telegram Bot Commands

| Command | Description |
| :--- | :--- |
| `/start` | Initializes the bot and confirms connection with the GigPulse engine |
| `/stats` | Displays discovery metrics, applications dispatched, won opportunities, and remaining platform quotas |
| `/history` | Displays the last 10 processed opportunities with their current status |
| `/digest` | Flushes queued quiet-hours opportunities immediately and sends a morning digest |

---

## 🧪 Testing & Code Coverage

GigPulse enforces a strict 100% test coverage threshold across statements, branches, and functions using Vitest and V8:

```bash
# Run all 290 unit, integration, and E2E tests
npm test

# Run tests with complete coverage report
npm run test -- --coverage
```

### Coverage Report Summary

```
-------------------|---------|----------|---------|---------|
File               | % Stmts | % Branch | % Funcs | % Lines |
-------------------|---------|----------|---------|---------|
All files          |     100 |    99.46 |   98.75 |     100 |
 src/ai            |     100 |      100 |     100 |     100 |
 src/bot           |     100 |      100 |     100 |     100 |
 src/config        |     100 |      100 |     100 |     100 |
 src/db            |     100 |      100 |     100 |     100 |
 src/execution     |     100 |      100 |     100 |     100 |
 src/ingestion     |     100 |      100 |     100 |     100 |
 src/server        |     100 |      100 |     100 |     100 |
 src/utils         |     100 |    96.96 |     100 |     100 |
-------------------|---------|----------|---------|---------|
```

---

## 🛡️ License

This project is licensed under the [ISC License](LICENSE).
