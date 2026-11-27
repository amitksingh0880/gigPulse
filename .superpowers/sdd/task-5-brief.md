# Task 5 Brief: Telegram Bot Dispatcher with Interactive Cards

## Objectives
- Install `grammy`:
  `npm install grammy`
- Implement `src/bot/keyboards.ts`:
  - Inline keyboards using grammY `InlineKeyboard`:
    - `createOpportunityKeyboard(oppId: string, applyMethod: string, url: string)`:
      - `[🚀 1-Click Apply]` (callback `apply:<id>`)
      - `[📋 Copy Proposal]` (callback `copy:<id>`)
      - `[❌ Dismiss]` (callback `dismiss:<id>`)
- Implement `src/bot/formatters.ts`:
  - `formatOpportunityCard(opp: Opportunity, evalResult: EvaluationResult): string`
    - Formats HTML card with match score %, platform, budget/compensation, title, company, problem summary, and proposed approach.
  - `formatMorningDigest(opps: Array<{ opp: Opportunity, evalResult: EvaluationResult }>): string`
- Implement `src/bot/telegram.ts`:
  - `TelegramBotService` class.
  - Manages `Bot` instance.
  - Quiet hours evaluation: if `config.quietHours.enabled` and current time is within `quietHours.start` - `quietHours.end`, holds non-urgent alert in SQLite queue for the morning digest; otherwise sends immediately.
  - Callback handlers:
    - `apply:<id>`: calls execution bridge / marks status as `APPLIED`.
    - `copy:<id>`: replies with the exact cover letter/proposal text in an easy-to-copy code block.
    - `dismiss:<id>`: marks status as `CLOSED` and edits the message to show "Dismissed".
  - Commands:
    - `/stats`: Shows totals (scraped, evaluated, applied, success rate).
    - `/history`: Displays recent 5 opportunities and current status.
    - `/status <id> <new_status>`: Updates status.
- Write unit tests in `tests/bot.test.ts` using Vitest with mocked grammY Bot/API and 100% test coverage.

## Non-Goals & Rules
- Do NOT dispatch subagents.
- TDD: write failing test, verify fail, implement code, verify pass.
- Elite code quality: strict TypeScript, clean message templates, robust callback handling.
- Maintain Vitest with 100% test coverage.
