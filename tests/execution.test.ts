import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'events';
import { Writable } from 'stream';
import type { SMTPConfig } from '../src/types/index.js';
import type { Opportunity, EvaluationResult, OpportunityWithEval } from '../src/types/index.js';

// Import from index and from individual modules to ensure 100% module coverage
import {
  MailerService,
  LauncherService,
  ExecutionBridge,
} from '../src/execution/index.js';

// Mock nodemailer
const mockSendMail = vi.fn();
const mockCreateTransport = vi.fn((..._args: unknown[]) => ({
  sendMail: mockSendMail,
}));

vi.mock('nodemailer', () => ({
  default: {
    createTransport: (...args: unknown[]) => mockCreateTransport(...(args as [unknown])),
  },
  createTransport: (...args: unknown[]) => mockCreateTransport(...(args as [unknown])),
}));

// Mock child_process
interface MockProcess extends EventEmitter {
  stdin: Writable & { destroyed?: boolean };
  stdout: EventEmitter;
  stderr: EventEmitter;
  kill: () => boolean;
}

let mockExecImplementation: (cmd: string, cb: (err: Error | null, stdout: string, stderr: string) => void) => void;
let mockSpawnImplementation: (cmd: string, args: string[], options?: unknown) => MockProcess;

vi.mock('child_process', () => ({
  exec: (cmd: string, cb: (err: Error | null, stdout: string, stderr: string) => void) => {
    return mockExecImplementation(cmd, cb);
  },
  spawn: (cmd: string, args: string[], options?: unknown) => {
    return mockSpawnImplementation(cmd, args, options);
  },
}));

function createMockProcess(options?: {
  exitCode?: number;
  shouldError?: boolean;
  error?: Error;
  emitStdinError?: boolean;
  stdinWriteError?: Error;
}): MockProcess {
  const stdin = new Writable({
    write(_chunk, _encoding, callback) {
      if (options?.stdinWriteError) {
        callback(options.stdinWriteError);
      } else {
        callback();
      }
    },
  }) as Writable & { destroyed?: boolean };

  const proc = new EventEmitter() as MockProcess;
  proc.stdin = stdin;
  proc.stdout = new EventEmitter();
  proc.stderr = new EventEmitter();
  proc.kill = () => true;

  process.nextTick(() => {
    if (options?.emitStdinError) {
      proc.stdin.emit('error', new Error('Stdin EPIPE error'));
    }
    if (options?.stdinWriteError) {
      proc.stdin.emit('error', options.stdinWriteError);
    }
    if (options?.shouldError) {
      proc.emit('error', options.error ?? new Error('Spawn process failed'));
    } else if (options?.stdinWriteError) {
      proc.emit('close', 1);
    } else {
      proc.emit('close', options?.exitCode ?? 0);
    }
  });

  return proc;
}

describe('Execution Module Exports', () => {
  it('exports MailerService, LauncherService, and ExecutionBridge from index', () => {
    expect(MailerService).toBeDefined();
    expect(LauncherService).toBeDefined();
    expect(ExecutionBridge).toBeDefined();
  });
});

describe('MailerService', () => {
  const validConfig: SMTPConfig = {
    host: 'smtp.example.com',
    port: 587,
    user: 'user@example.com',
    pass: 'secretpassword',
    from: 'GigPulse Dispatcher <dispatcher@example.com>',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockSendMail.mockReset();
    mockCreateTransport.mockClear();
    mockSendMail.mockResolvedValue({ messageId: '<msg-12345@example.com>' });
  });

  describe('constructor and isConfigured()', () => {
    it('returns true when full SMTPConfig is provided', () => {
      const mailer = new MailerService(validConfig);
      expect(mailer.isConfigured()).toBe(true);
    });

    it('accepts an injected custom transporter in constructor', async () => {
      const customSendMail = vi.fn().mockResolvedValue({ messageId: '<custom-id>' });
      const customTransporter = { sendMail: customSendMail } as any;
      const mailer = new MailerService(validConfig, customTransporter);

      expect(mailer.isConfigured()).toBe(true);
      const res = await mailer.sendEmail({
        to: 'user@example.com',
        subject: 'Custom Transporter',
        text: 'Body text',
      });
      expect(res.success).toBe(true);
      expect(res.messageId).toBe('<custom-id>');
      expect(customSendMail).toHaveBeenCalled();
    });

    it('returns false when config is null or undefined', () => {
      const mailer1 = new MailerService();
      const mailer2 = new MailerService(null as unknown as undefined);
      expect(mailer1.isConfigured()).toBe(false);
      expect(mailer2.isConfigured()).toBe(false);
    });

    it('returns false when required fields are missing or empty', () => {
      expect(new MailerService({ ...validConfig, host: '' }).isConfigured()).toBe(false);
      expect(new MailerService({ ...validConfig, host: '   ' }).isConfigured()).toBe(false);
      expect(new MailerService({ ...validConfig, port: 0 }).isConfigured()).toBe(false);
      expect(new MailerService({ ...validConfig, port: -5 }).isConfigured()).toBe(false);
      expect(new MailerService({ ...validConfig, user: '' }).isConfigured()).toBe(false);
      expect(new MailerService({ ...validConfig, user: '   ' }).isConfigured()).toBe(false);
      expect(new MailerService({ ...validConfig, pass: '' }).isConfigured()).toBe(false);
      expect(new MailerService({ ...validConfig, pass: '   ' }).isConfigured()).toBe(false);
      expect(new MailerService({ ...validConfig, from: '' }).isConfigured()).toBe(false);
      expect(new MailerService({ ...validConfig, from: '   ' }).isConfigured()).toBe(false);
    });
  });

  describe('sendEmail()', () => {
    it('fails gracefully when SMTP is not configured', async () => {
      const mailer = new MailerService();
      const result = await mailer.sendEmail({
        to: 'client@example.com',
        subject: 'Job Proposal',
        text: 'Hello, this is my proposal.',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('SMTP is not configured');
      expect(mockSendMail).not.toHaveBeenCalled();
    });

    it('fails gracefully when recipient email is invalid', async () => {
      const mailer = new MailerService(validConfig);
      const invalidEmails = [
        'invalid-email',
        'missing-at.com',
        'user@',
        '@domain.com',
        '',
        '   ',
        undefined as unknown as string,
        null as unknown as string,
      ];

      for (const email of invalidEmails) {
        const result = await mailer.sendEmail({
          to: email,
          subject: 'Job Proposal',
          text: 'Hello',
        });
        expect(result.success).toBe(false);
        expect(result.error).toMatch(/invalid recipient email/i);
      }
      expect(mockSendMail).not.toHaveBeenCalled();
    });

    it('dispatches email successfully when configured and email is valid', async () => {
      const mailer = new MailerService(validConfig);
      const result = await mailer.sendEmail({
        to: 'client@example.com',
        subject: 'Proposal: Senior React Dev',
        text: 'Proposal plain text',
        html: '<p>Proposal plain text</p>',
      });

      expect(result.success).toBe(true);
      expect(result.messageId).toBe('<msg-12345@example.com>');
      expect(mockCreateTransport).toHaveBeenCalledWith(
        expect.objectContaining({
          host: 'smtp.example.com',
          port: 587,
          secure: false,
          auth: {
            user: 'user@example.com',
            pass: 'secretpassword',
          },
        })
      );
      expect(mockSendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          from: validConfig.from,
          to: 'client@example.com',
          subject: 'Proposal: Senior React Dev',
          text: 'Proposal plain text',
          html: '<p>Proposal plain text</p>',
        })
      );
    });

    it('uses secure: true when port is 465', async () => {
      const secureConfig: SMTPConfig = { ...validConfig, port: 465 };
      const mailer = new MailerService(secureConfig);
      await mailer.sendEmail({
        to: 'client@example.com',
        subject: 'Proposal',
        text: 'Hi',
      });

      expect(mockCreateTransport).toHaveBeenCalledWith(
        expect.objectContaining({
          port: 465,
          secure: true,
        })
      );
    });

    it('handles transport error / authentication rejection gracefully', async () => {
      mockSendMail.mockRejectedValueOnce(new Error('Invalid login: 535 Authentication failed'));
      const mailer = new MailerService(validConfig);

      const result = await mailer.sendEmail({
        to: 'client@example.com',
        subject: 'Job Proposal',
        text: 'Hello',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('535 Authentication failed');
    });

    it('handles non-Error throw gracefully', async () => {
      mockSendMail.mockRejectedValueOnce('Network timeout error string');
      const mailer = new MailerService(validConfig);

      const result = await mailer.sendEmail({
        to: 'client@example.com',
        subject: 'Job Proposal',
        text: 'Hello',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Network timeout error string');
    });

    it('reuses existing transporter on subsequent sendEmail calls', async () => {
      const mailer = new MailerService(validConfig);
      await mailer.sendEmail({
        to: 'first@example.com',
        subject: 'First',
        text: 'Text 1',
      });
      await mailer.sendEmail({
        to: 'second@example.com',
        subject: 'Second',
        text: 'Text 2',
      });
      expect(mockCreateTransport).toHaveBeenCalledTimes(1);
    });

    it('falls back to default messageId when sendMail resolves without one', async () => {
      mockSendMail.mockResolvedValueOnce({});
      const mailer = new MailerService(validConfig);

      const result = await mailer.sendEmail({
        to: 'client@example.com',
        subject: 'Job Proposal',
        text: 'Hello',
      });

      expect(result.success).toBe(true);
      expect(result.messageId).toBeDefined();
    });
  });
});

describe('LauncherService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExecImplementation = (_cmd, cb) => {
      cb(null, '', '');
    };
    mockSpawnImplementation = () => {
      return createMockProcess({ exitCode: 0 });
    };
  });

  describe('launchBrowser()', () => {
    it('handles non-string or undefined urls gracefully in launchBrowser', async () => {
      const launcher = new LauncherService('win32');
      expect(await launcher.launchBrowser(undefined as unknown as string)).toBe(false);
      expect(await launcher.launchBrowser(null as unknown as string)).toBe(false);
      expect(await launcher.launchBrowser(123 as unknown as string)).toBe(false);
    });

    it('validates URLs and rejects invalid URLs or unsupported protocols', async () => {
      const launcher = new LauncherService('win32');
      const invalidUrls = [
        '',
        'not-a-url',
        'ftp://example.com/file',
        'javascript:alert(1)',
        'file:///etc/passwd',
      ];

      for (const url of invalidUrls) {
        const launched = await launcher.launchBrowser(url);
        expect(launched).toBe(false);
      }
    });

    it('launches browser on win32 using start command', async () => {
      let executedCmd = '';
      mockExecImplementation = (cmd, cb) => {
        executedCmd = cmd;
        cb(null, '', '');
      };

      const launcher = new LauncherService('win32');
      const launched = await launcher.launchBrowser('https://upwork.com/jobs/123');

      expect(launched).toBe(true);
      expect(executedCmd).toContain('start "" "https://upwork.com/jobs/123"');
    });

    it('launches browser on darwin using open command', async () => {
      let executedCmd = '';
      mockExecImplementation = (cmd, cb) => {
        executedCmd = cmd;
        cb(null, '', '');
      };

      const launcher = new LauncherService('darwin');
      const launched = await launcher.launchBrowser('https://upwork.com/jobs/123');

      expect(launched).toBe(true);
      expect(executedCmd).toBe('open "https://upwork.com/jobs/123"');
    });

    it('launches browser on linux using xdg-open command', async () => {
      let executedCmd = '';
      mockExecImplementation = (cmd, cb) => {
        executedCmd = cmd;
        cb(null, '', '');
      };

      const launcher = new LauncherService('linux');
      const launched = await launcher.launchBrowser('https://upwork.com/jobs/123');

      expect(launched).toBe(true);
      expect(executedCmd).toBe('xdg-open "https://upwork.com/jobs/123"');
    });

    it('returns false on unsupported platform', async () => {
      const launcher = new LauncherService('unknown' as NodeJS.Platform);
      const launched = await launcher.launchBrowser('https://example.com');
      expect(launched).toBe(false);
    });

    it('returns false when exec fails with an error', async () => {
      mockExecImplementation = (_cmd, cb) => {
        cb(new Error('Command failed: browser not found'), '', '');
      };

      const launcher = new LauncherService('win32');
      const launched = await launcher.launchBrowser('https://example.com');
      expect(launched).toBe(false);
    });

    it('defaults to process.platform when no platform argument passed', () => {
      const launcher = new LauncherService();
      expect(launcher.getPlatform()).toBe(process.platform);
    });
  });

  describe('copyToClipboard()', () => {
    it('copies to clipboard on win32 using clip tool', async () => {
      let spawnedCmd = '';
      mockSpawnImplementation = (cmd) => {
        spawnedCmd = cmd;
        return createMockProcess({ exitCode: 0 });
      };

      const launcher = new LauncherService('win32');
      const result = await launcher.copyToClipboard('Hello Clipboard');

      expect(result).toBe(true);
      expect(spawnedCmd).toBe('clip');
    });

    it('copies to clipboard on darwin using pbcopy tool', async () => {
      let spawnedCmd = '';
      mockSpawnImplementation = (cmd) => {
        spawnedCmd = cmd;
        return createMockProcess({ exitCode: 0 });
      };

      const launcher = new LauncherService('darwin');
      const result = await launcher.copyToClipboard('Hello Clipboard');

      expect(result).toBe(true);
      expect(spawnedCmd).toBe('pbcopy');
    });

    it('copies to clipboard on linux using xclip tool', async () => {
      let spawnedCmd = '';
      let spawnedArgs: string[] = [];
      mockSpawnImplementation = (cmd, args) => {
        spawnedCmd = cmd;
        spawnedArgs = args;
        return createMockProcess({ exitCode: 0 });
      };

      const launcher = new LauncherService('linux');
      const result = await launcher.copyToClipboard('Hello Clipboard');

      expect(result).toBe(true);
      expect(spawnedCmd).toBe('xclip');
      expect(spawnedArgs).toEqual(['-selection', 'clipboard']);
    });

    it('falls back to xsel on linux when xclip fails with ENOENT error', async () => {
      const commands: string[] = [];
      mockSpawnImplementation = (cmd) => {
        commands.push(cmd);
        if (cmd === 'xclip') {
          return createMockProcess({ shouldError: true, error: new Error('ENOENT xclip not found') });
        }
        return createMockProcess({ exitCode: 0 });
      };

      const launcher = new LauncherService('linux');
      const result = await launcher.copyToClipboard('Hello Clipboard');

      expect(result).toBe(true);
      expect(commands).toEqual(['xclip', 'xsel']);
    });

    it('falls back to xsel on linux when xclip exits with non-zero exit code', async () => {
      const commands: string[] = [];
      mockSpawnImplementation = (cmd) => {
        commands.push(cmd);
        if (cmd === 'xclip') {
          return createMockProcess({ exitCode: 1 });
        }
        return createMockProcess({ exitCode: 0 });
      };

      const launcher = new LauncherService('linux');
      const result = await launcher.copyToClipboard('Hello Clipboard');

      expect(result).toBe(true);
      expect(commands).toEqual(['xclip', 'xsel']);
    });

    it('returns false on linux when both xclip and xsel fail', async () => {
      mockSpawnImplementation = () => {
        return createMockProcess({ exitCode: 1 });
      };

      const launcher = new LauncherService('linux');
      const result = await launcher.copyToClipboard('Hello Clipboard');

      expect(result).toBe(false);
    });

    it('returns false on win32 when process exits with non-zero code', async () => {
      mockSpawnImplementation = () => {
        return createMockProcess({ exitCode: 1 });
      };

      const launcher = new LauncherService('win32');
      const result = await launcher.copyToClipboard('Hello Clipboard');

      expect(result).toBe(false);
    });

    it('returns false on darwin when process emits error', async () => {
      mockSpawnImplementation = () => {
        return createMockProcess({ shouldError: true, error: new Error('pbcopy failed') });
      };

      const launcher = new LauncherService('darwin');
      const result = await launcher.copyToClipboard('Hello Clipboard');

      expect(result).toBe(false);
    });

    it('returns false on unsupported platform', async () => {
      const launcher = new LauncherService('unknown' as NodeJS.Platform);
      const result = await launcher.copyToClipboard('Hello');
      expect(result).toBe(false);
    });

    it('handles stdin write error via callback gracefully', async () => {
      mockSpawnImplementation = () => {
        return createMockProcess({ stdinWriteError: new Error('Write stream error') });
      };

      const launcher = new LauncherService('win32');
      const result = await launcher.copyToClipboard('Hello');
      expect(result).toBe(false);
    });

    it('handles stdin error event gracefully', async () => {
      mockSpawnImplementation = () => {
        return createMockProcess({ emitStdinError: true });
      };

      const launcher = new LauncherService('win32');
      const result = await launcher.copyToClipboard('Hello');
      expect(result).toBe(false);
    });

    it('handles synchronous spawn throw gracefully', async () => {
      mockSpawnImplementation = () => {
        throw new Error('Sync spawn failed');
      };

      const launcher = new LauncherService('win32');
      const result = await launcher.copyToClipboard('Hello');
      expect(result).toBe(false);
    });
  });

  describe('prepareApplication()', () => {
    it('returns both true when browser launch and clipboard stage succeed', async () => {
      const launcher = new LauncherService('win32');
      const result = await launcher.prepareApplication('https://example.com/apply', 'My proposal text');

      expect(result).toEqual({
        url: 'https://example.com/apply',
        browserLaunched: true,
        clipboardStaged: true,
      });
    });

    it('handles failure when browser launch fails', async () => {
      mockExecImplementation = (_cmd, cb) => {
        cb(new Error('Browser failed'), '', '');
      };

      const launcher = new LauncherService('win32');
      const result = await launcher.prepareApplication('https://example.com/apply', 'My proposal text');

      expect(result).toEqual({
        url: 'https://example.com/apply',
        browserLaunched: false,
        clipboardStaged: true,
      });
    });

    it('handles failure when clipboard stage fails', async () => {
      mockSpawnImplementation = () => {
        return createMockProcess({ exitCode: 1 });
      };

      const launcher = new LauncherService('win32');
      const result = await launcher.prepareApplication('https://example.com/apply', 'My proposal text');

      expect(result).toEqual({
        url: 'https://example.com/apply',
        browserLaunched: true,
        clipboardStaged: false,
      });
    });
  });
});

describe('ExecutionBridge', () => {
  let mockMailer: MailerService;
  let mockLauncher: LauncherService;

  const sampleOpportunity: Opportunity = {
    id: 'opp-1',
    sourceId: 'src-1',
    platform: 'HN',
    track: 'freelance',
    title: 'Senior Node.js Developer',
    company: 'Acme Corp',
    description: 'Looking for a skilled backend engineer. Reach out at jobs@acme.com',
    compensation: '$100/hr',
    url: 'https://news.ycombinator.com/item?id=123',
    applyMethod: 'direct_email',
    postedAt: new Date().toISOString(),
  };

  const sampleEvalResult: EvaluationResult = {
    score: 92,
    fitReason: 'Strong Node.js background',
    proposal: 'Hi Acme team, I am an experienced Node.js developer interested in your project.',
    passedFilter: true,
  };

  beforeEach(() => {
    mockMailer = new MailerService({
      host: 'smtp.example.com',
      port: 587,
      user: 'user@example.com',
      pass: 'secret',
      from: 'GigPulse <pulse@example.com>',
    });
    mockLauncher = new LauncherService('win32');
  });

  describe('execute() - direct_email method', () => {
    it('extracts contact email from opp.url if url contains email', async () => {
      vi.spyOn(mockMailer, 'sendEmail').mockResolvedValueOnce({
        success: true,
        messageId: '<msg-1@example.com>',
      });

      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp: Opportunity = {
        ...sampleOpportunity,
        url: 'mailto:contact@acmecorp.io?subject=Application',
      };

      const res = await bridge.execute(opp, sampleEvalResult);

      expect(res.success).toBe(true);
      expect(res.method).toBe('direct_email');
      expect(res.details).toContain('contact@acmecorp.io');
      expect(mockMailer.sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'contact@acmecorp.io',
          subject: 'Application: Senior Node.js Developer - Acme Corp',
          text: sampleEvalResult.proposal,
        })
      );
    });

    it('extracts contact email from opp.metadata.email when url has none', async () => {
      vi.spyOn(mockMailer, 'sendEmail').mockResolvedValueOnce({
        success: true,
        messageId: '<msg-2@example.com>',
      });

      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp: Opportunity = {
        ...sampleOpportunity,
        url: 'https://example.com/apply',
        metadata: {
          email: 'founder@acmecorp.io',
        },
      };

      const res = await bridge.execute(opp, sampleEvalResult);

      expect(res.success).toBe(true);
      expect(res.method).toBe('direct_email');
      expect(mockMailer.sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'founder@acmecorp.io',
        })
      );
    });

    it('extracts contact email from opp.metadata.contactEmail', async () => {
      vi.spyOn(mockMailer, 'sendEmail').mockResolvedValueOnce({
        success: true,
        messageId: '<msg-3@example.com>',
      });

      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp: Opportunity = {
        ...sampleOpportunity,
        url: 'https://example.com/apply',
        metadata: {
          contactEmail: 'hr@acmecorp.io',
        },
      };

      const res = await bridge.execute(opp, sampleEvalResult);

      expect(res.success).toBe(true);
      expect(mockMailer.sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'hr@acmecorp.io',
        })
      );
    });

    it('extracts contact email from opp.metadata.contact', async () => {
      vi.spyOn(mockMailer, 'sendEmail').mockResolvedValueOnce({
        success: true,
        messageId: '<msg-contact@example.com>',
      });

      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp: Opportunity = {
        ...sampleOpportunity,
        url: 'https://example.com/apply',
        metadata: {
          contact: 'recruiter@acmecorp.io',
        },
      };

      const res = await bridge.execute(opp, sampleEvalResult);

      expect(res.success).toBe(true);
      expect(mockMailer.sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'recruiter@acmecorp.io',
        })
      );
    });

    it('extracts contact email from general metadata field string', async () => {
      vi.spyOn(mockMailer, 'sendEmail').mockResolvedValueOnce({
        success: true,
        messageId: '<msg-generic@example.com>',
      });

      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp: Opportunity = {
        ...sampleOpportunity,
        url: 'https://example.com/apply',
        metadata: {
          customNotes: 'Please forward to engineering-leads@acmecorp.io for review',
        },
      };

      const res = await bridge.execute(opp, sampleEvalResult);

      expect(res.success).toBe(true);
      expect(mockMailer.sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'engineering-leads@acmecorp.io',
        })
      );
    });

    it('falls back to extracting email from opp.description when url and metadata have none', async () => {
      vi.spyOn(mockMailer, 'sendEmail').mockResolvedValueOnce({
        success: true,
        messageId: '<msg-4@example.com>',
      });

      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp: Opportunity = {
        ...sampleOpportunity,
        url: 'https://example.com/apply',
        metadata: {},
        description: 'Send resume to hiring@acmecorp.io directly.',
      };

      const res = await bridge.execute(opp, sampleEvalResult);

      expect(res.success).toBe(true);
      expect(mockMailer.sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'hiring@acmecorp.io',
        })
      );
    });

    it('fails when no contact email can be found in url, metadata, or description', async () => {
      const sendEmailSpy = vi.spyOn(mockMailer, 'sendEmail');

      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp: Opportunity = {
        ...sampleOpportunity,
        url: 'https://example.com/apply',
        metadata: {},
        description: 'No email mentioned anywhere here.',
      };

      const res = await bridge.execute(opp, sampleEvalResult);

      expect(res.success).toBe(false);
      expect(res.method).toBe('direct_email');
      expect(res.error).toMatch(/no contact email found/i);
      expect(sendEmailSpy).not.toHaveBeenCalled();
    });

    it('handles email dispatch failure gracefully', async () => {
      vi.spyOn(mockMailer, 'sendEmail').mockResolvedValueOnce({
        success: false,
        error: 'SMTP connection timeout',
      });

      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp: Opportunity = {
        ...sampleOpportunity,
        url: 'mailto:jobs@acmecorp.io',
      };

      const res = await bridge.execute(opp, sampleEvalResult);

      expect(res.success).toBe(false);
      expect(res.method).toBe('direct_email');
      expect(res.error).toContain('SMTP connection timeout');
    });

    it('formats subject without company name if company is empty', async () => {
      vi.spyOn(mockMailer, 'sendEmail').mockResolvedValueOnce({
        success: true,
      });

      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp: Opportunity = {
        ...sampleOpportunity,
        company: '',
        url: 'mailto:jobs@acmecorp.io',
      };

      await bridge.execute(opp, sampleEvalResult);

      expect(mockMailer.sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          subject: 'Application: Senior Node.js Developer',
        })
      );
    });

    it('handles empty proposal text by passing undefined html', async () => {
      vi.spyOn(mockMailer, 'sendEmail').mockResolvedValueOnce({
        success: true,
      });

      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp: Opportunity = {
        ...sampleOpportunity,
        url: 'mailto:jobs@acmecorp.io',
      };

      await bridge.execute(opp, { ...sampleEvalResult, proposal: '' });

      expect(mockMailer.sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'jobs@acmecorp.io',
          text: '',
          html: undefined,
        })
      );
    });
  });

  describe('execute() - web_form and marketplace_bid methods', () => {
    it('stages proposal to clipboard and launches browser for web_form', async () => {
      vi.spyOn(mockLauncher, 'prepareApplication').mockResolvedValueOnce({
        url: 'https://careers.google.com/jobs/123',
        browserLaunched: true,
        clipboardStaged: true,
      });

      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp: Opportunity = {
        ...sampleOpportunity,
        applyMethod: 'web_form',
        url: 'https://careers.google.com/jobs/123',
      };

      const res = await bridge.execute(opp, sampleEvalResult);

      expect(res.success).toBe(true);
      expect(res.method).toBe('web_form');
      expect(res.details).toContain('https://careers.google.com/jobs/123');
      expect(mockLauncher.prepareApplication).toHaveBeenCalledWith(
        'https://careers.google.com/jobs/123',
        sampleEvalResult.proposal
      );
    });

    it('stages proposal to clipboard and launches browser for marketplace_bid', async () => {
      vi.spyOn(mockLauncher, 'prepareApplication').mockResolvedValueOnce({
        url: 'https://upwork.com/jobs/~0123',
        browserLaunched: true,
        clipboardStaged: true,
      });

      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp: Opportunity = {
        ...sampleOpportunity,
        applyMethod: 'marketplace_bid',
        url: 'https://upwork.com/jobs/~0123',
      };

      const res = await bridge.execute(opp, sampleEvalResult);

      expect(res.success).toBe(true);
      expect(res.method).toBe('marketplace_bid');
      expect(res.details).toContain('https://upwork.com/jobs/~0123');
    });

    it('returns failure when browser launch fails', async () => {
      vi.spyOn(mockLauncher, 'prepareApplication').mockResolvedValueOnce({
        url: 'https://upwork.com/jobs/~0123',
        browserLaunched: false,
        clipboardStaged: true,
      });

      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp: Opportunity = {
        ...sampleOpportunity,
        applyMethod: 'marketplace_bid',
        url: 'https://upwork.com/jobs/~0123',
      };

      const res = await bridge.execute(opp, sampleEvalResult);

      expect(res.success).toBe(false);
      expect(res.method).toBe('marketplace_bid');
      expect(res.error).toMatch(/failed to launch browser/i);
    });

    it('returns failure when clipboard staging fails', async () => {
      vi.spyOn(mockLauncher, 'prepareApplication').mockResolvedValueOnce({
        url: 'https://upwork.com/jobs/~0123',
        browserLaunched: true,
        clipboardStaged: false,
      });

      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp: Opportunity = {
        ...sampleOpportunity,
        applyMethod: 'marketplace_bid',
        url: 'https://upwork.com/jobs/~0123',
      };

      const res = await bridge.execute(opp, sampleEvalResult);

      expect(res.success).toBe(false);
      expect(res.method).toBe('marketplace_bid');
      expect(res.error).toMatch(/failed to stage proposal to clipboard/i);
    });
  });

  describe('execute() - unsupported method', () => {
    it('returns failure for unsupported applyMethod', async () => {
      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp = {
        ...sampleOpportunity,
        applyMethod: 'carrier_pigeon' as any,
      };

      const res = await bridge.execute(opp, sampleEvalResult);

      expect(res.success).toBe(false);
      expect(res.error).toMatch(/unsupported apply method/i);
    });
  });

  describe('apply() - ExecutionBridge interface', () => {
    it('implements apply callback and delegates to execute() with OpportunityWithEval', async () => {
      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const executeSpy = vi.spyOn(bridge, 'execute').mockResolvedValueOnce({
        success: true,
        method: 'direct_email',
        details: 'Email successfully sent to contact@acme.com',
      });

      const oppWithEval: OpportunityWithEval = {
        ...sampleOpportunity,
        score: 95,
        proposalText: 'Here is my customized pitch.',
        fitReason: 'Top tier match',
      };

      const result = await bridge.apply(oppWithEval);

      expect(result).toBeDefined();
      expect(result?.success).toBe(true);
      expect(result?.message).toContain('Email successfully sent');
      expect(executeSpy).toHaveBeenCalledWith(
        oppWithEval,
        expect.objectContaining({
          score: 95,
          proposal: 'Here is my customized pitch.',
          fitReason: 'Top tier match',
        })
      );
    });

    it('handles metadata with non-string properties without errors', async () => {
      vi.spyOn(mockMailer, 'sendEmail').mockResolvedValueOnce({
        success: true,
        messageId: '<msg-meta-nonstring@example.com>',
      });

      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp: Opportunity = {
        ...sampleOpportunity,
        url: '',
        metadata: {
          count: 42,
          active: true,
          nested: { foo: 'bar' },
          email: 'valid@example.com',
        },
      };

      const res = await bridge.execute(opp, sampleEvalResult);
      expect(res.success).toBe(true);
      expect(mockMailer.sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'valid@example.com' })
      );
    });

    it('handles metadata where email/contactEmail/contact are non-strings', async () => {
      vi.spyOn(mockMailer, 'sendEmail').mockResolvedValueOnce({
        success: true,
        messageId: '<msg-meta-obj@example.com>',
      });

      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp: Opportunity = {
        ...sampleOpportunity,
        url: '',
        metadata: {
          email: 123 as any,
          contactEmail: true as any,
          contact: { name: 'Bob' } as any,
          fallbackEmail: 'fallback@example.com',
        },
      };

      const res = await bridge.execute(opp, sampleEvalResult);
      expect(res.success).toBe(true);
      expect(mockMailer.sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'fallback@example.com' })
      );
    });

    it('handles missing or empty url, metadata, and description in opp', async () => {
      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp: Opportunity = {
        ...sampleOpportunity,
        url: '',
        metadata: undefined,
        description: '',
      };

      const res = await bridge.execute(opp, sampleEvalResult);
      expect(res.success).toBe(false);
      expect(res.error).toMatch(/no contact email found/i);
    });

    it('handles undefined messageId and error in mailer response fallbacks', async () => {
      vi.spyOn(mockMailer, 'sendEmail')
        .mockResolvedValueOnce({ success: true, messageId: undefined })
        .mockResolvedValueOnce({ success: false, error: undefined });

      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const opp: Opportunity = {
        ...sampleOpportunity,
        url: 'mailto:client@example.com',
      };

      const res1 = await bridge.execute(opp, sampleEvalResult);
      expect(res1.success).toBe(true);
      expect(res1.details).toContain('Message ID: unknown');

      const res2 = await bridge.execute(opp, sampleEvalResult);
      expect(res2.success).toBe(false);
      expect(res2.error).toBe('Failed to dispatch email');
    });

    it('falls back to empty strings and 0 in apply() when eval fields and nested eval are empty', async () => {
      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const executeSpy = vi.spyOn(bridge, 'execute').mockResolvedValueOnce({
        success: true,
        method: 'direct_email',
        details: 'Sent',
      });

      const oppWithEval: OpportunityWithEval = {
        ...sampleOpportunity,
        score: undefined,
        fitReason: undefined,
        proposalText: undefined,
        evaluation: null,
      };

      const result = await bridge.apply(oppWithEval);
      expect(result?.success).toBe(true);
      expect(executeSpy).toHaveBeenCalledWith(
        oppWithEval,
        expect.objectContaining({
          score: 0,
          fitReason: '',
          proposal: '',
        })
      );
    });

    it('falls back to opp.evaluation object when top-level eval fields are missing', async () => {
      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      const executeSpy = vi.spyOn(bridge, 'execute').mockResolvedValueOnce({
        success: true,
        method: 'direct_email',
        details: 'Email sent',
      });

      const oppWithEval: OpportunityWithEval = {
        ...sampleOpportunity,
        score: undefined,
        proposalText: undefined,
        evaluation: {
          opportunityId: sampleOpportunity.id,
          score: 88,
          fitReason: 'Good fit',
          proposalText: 'Nested evaluation proposal',
          status: 'DISCOVERED',
        },
      };

      const result = await bridge.apply(oppWithEval);

      expect(result?.success).toBe(true);
      expect(executeSpy).toHaveBeenCalledWith(
        oppWithEval,
        expect.objectContaining({
          score: 88,
          proposal: 'Nested evaluation proposal',
          fitReason: 'Good fit',
        })
      );
    });

    it('returns failure message when execute fails in apply()', async () => {
      const bridge = new ExecutionBridge(mockMailer, mockLauncher);
      vi.spyOn(bridge, 'execute').mockResolvedValueOnce({
        success: false,
        method: 'web_form',
        error: 'Failed to launch browser',
      });

      const oppWithEval: OpportunityWithEval = {
        ...sampleOpportunity,
        applyMethod: 'web_form',
      };

      const result = await bridge.apply(oppWithEval);

      expect(result?.success).toBe(false);
      expect(result?.message).toContain('Failed to launch browser');
    });

    it('constructs default MailerService and LauncherService instances', () => {
      const bridge = new ExecutionBridge();
      expect(bridge).toBeInstanceOf(ExecutionBridge);
    });
  });
});
