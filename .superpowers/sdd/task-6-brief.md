# Task 6 Brief: Execution Bridge (Direct SMTP & Browser Clipboard Launcher)

## Objectives
- Install `nodemailer` and `@types/nodemailer`:
  `npm install nodemailer` and `npm install -D @types/nodemailer`
- Implement `src/execution/mailer.ts`:
  - `MailerService` class accepting optional `SMTPConfig`.
  - `isConfigured(): boolean`.
  - `sendEmail(options: { to: string; subject: string; text: string; html?: string }): Promise<{ success: boolean; messageId?: string; error?: string }>`.
  - Validates recipient email using `EMAIL_REGEX` from `src/utils/registry.ts`.
  - Defensive error handling with descriptive failures (e.g., SMTP unconfigured, connection timeout, auth failure).
- Implement `src/execution/launcher.ts`:
  - `LauncherService` class.
  - `launchBrowser(url: string): Promise<boolean>`: Launches system default browser using OS command (`start` on win32, `xdg-open` on linux, `open` on darwin) with URL validation.
  - `copyToClipboard(text: string): Promise<boolean>`: Stages text to OS clipboard using native command (`clip` on win32, `pbcopy` on darwin, `xclip` on linux).
  - `prepareApplication(url: string, proposalText: string): Promise<{ url: string; browserLaunched: boolean; clipboardStaged: boolean }>`: Coordinates both for 1-click apply.
- Write unit tests in `tests/execution.test.ts` using Vitest with mocked `nodemailer` and mocked `child_process`:
  - Maintain 100% test coverage across all branches and error handling.
  - Test email validation, SMTP configured/unconfigured, OS browser launcher per platform, clipboard copy, and error handling.
- Verify all tests pass: `npx vitest run tests/execution.test.ts`.

## Non-Goals & Rules
- Do NOT dispatch subagents.
- TDD: write failing tests first, verify fail, implement code, verify pass.
- Elite code quality: strict TypeScript (zero `any`), defensive error handling.
- Maintain Vitest with 100% test coverage.
