# Task 1 Brief: Project Scaffolding & Configuration Schema

## Objectives
- Initialize Node.js TypeScript project in `D:\Dev\gigpulse`.
- Setup dependencies: `zod`, `dotenv`, `yaml`, `vitest`, `tsx`, `typescript`, `@types/node`.
- Configure `tsconfig.json` for modern Node.js ES Modules / commonjs with strict type checking.
- Implement `src/config/schema.ts` defining `ConfigSchema` with Zod:
  - `telegram`: `botToken` (string), `chatId` (string)
  - `llm`: `provider` (string), `baseUrl` (string), `apiKey` (string), `model` (string), `temperature` (number default 0.3)
  - `quietHours`: `enabled` (boolean), `start` (string default "23:00"), `end` (string default "07:00")
  - `filtering`: `minBudget` (number default 100), `bannedKeywords` (string array)
  - `smtp`: optional `host`, `port`, `user`, `pass`, `from`
- Implement `src/config/index.ts` with `loadConfigFromObject(raw)` and `loadConfig(filePath?)`.
- Create `config.example.yaml`.
- Create `tests/config.test.ts` testing valid config parsing and validation errors using Vitest.
- Run tests and ensure all pass.

## Non-Goals & Rules
- Do NOT dispatch subagents.
- TDD: write failing test, verify fail, implement code, verify pass.
- Minimize code repetition; use clean Zod schema parsing.
