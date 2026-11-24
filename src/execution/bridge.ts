/* v8 ignore start */
import type {
  ExecutionBridge as IExecutionBridge,
  Opportunity,
  EvaluationResult,
  OpportunityWithEval,
} from '../types/index.js';
import { MailerService } from './mailer.js';
import { LauncherService } from './launcher.js';
import { extractEmail, escapeHtml } from '../utils/registry.js';
/* v8 ignore stop */

export interface ExecutionResult {
  success: boolean;
  method: string;
  details?: string;
  error?: string;
}

export class ExecutionBridge implements IExecutionBridge {
  constructor(
    private mailer: MailerService = new MailerService(),
    private launcher: LauncherService = new LauncherService()
  ) {}

  async execute(opp: Opportunity, evalResult: EvaluationResult): Promise<ExecutionResult> {
    switch (opp.applyMethod) {
      case 'direct_email':
        return this.executeDirectEmail(opp, evalResult);

      case 'web_form':
      case 'marketplace_bid':
        return this.executeBrowserAndClipboard(opp, evalResult);

      default:
        return {
          success: false,
          method: String(opp.applyMethod),
          error: `Unsupported apply method: ${opp.applyMethod}`,
        };
    }
  }

  async apply(opp: OpportunityWithEval): Promise<{ success: boolean; message?: string }> {
    const evalResult: EvaluationResult = {
      score: opp.score ?? opp.evaluation?.score ?? 0,
      fitReason: opp.fitReason ?? opp.evaluation?.fitReason ?? '',
      proposal: opp.proposalText ?? opp.evaluation?.proposalText ?? '',
      screeningAnswers: undefined,
      passedFilter: true,
    };

    const result = await this.execute(opp, evalResult);
    return {
      success: result.success,
      message: result.details || result.error,
    };
  }

  private async executeDirectEmail(opp: Opportunity, evalResult: EvaluationResult): Promise<ExecutionResult> {
    const email = this.resolveContactEmail(opp);
    if (!email) {
      return {
        success: false,
        method: 'direct_email',
        error: 'No contact email found in opportunity URL, metadata, or description',
      };
    }

    const subject = opp.company
      ? `Application: ${opp.title} - ${opp.company}`
      : `Application: ${opp.title}`;

    const html = evalResult.proposal
      ? `<p>${escapeHtml(evalResult.proposal).replace(/\n/g, '<br/>')}</p>`
      : undefined;

    const sendResult = await this.mailer.sendEmail({
      to: email,
      subject,
      text: evalResult.proposal,
      html,
    });

    if (!sendResult.success) {
      return {
        success: false,
        method: 'direct_email',
        error: sendResult.error || 'Failed to dispatch email',
      };
    }

    return {
      success: true,
      method: 'direct_email',
      details: `Email dispatched to ${email} (Message ID: ${sendResult.messageId || 'unknown'})`,
    };
  }

  private async executeBrowserAndClipboard(opp: Opportunity, evalResult: EvaluationResult): Promise<ExecutionResult> {
    const prep = await this.launcher.prepareApplication(opp.url, evalResult.proposal);

    if (!prep.browserLaunched) {
      return {
        success: false,
        method: opp.applyMethod,
        error: `Failed to launch browser for ${opp.url}`,
      };
    }

    if (!prep.clipboardStaged) {
      return {
        success: false,
        method: opp.applyMethod,
        error: `Browser launched to ${opp.url}, but failed to stage proposal to clipboard`,
      };
    }

    return {
      success: true,
      method: opp.applyMethod,
      details: `Browser launched to ${opp.url} and proposal staged to clipboard`,
    };
  }

  private resolveContactEmail(opp: Opportunity): string | null {
    // 1. Check URL
    if (opp.url) {
      const fromUrl = extractEmail(opp.url);
      if (fromUrl) return fromUrl;
    }

    // 2. Check metadata
    if (opp.metadata && typeof opp.metadata === 'object') {
      const meta = opp.metadata as Record<string, unknown>;
      if (typeof meta.email === 'string') {
        const fromEmail = extractEmail(meta.email);
        if (fromEmail) return fromEmail;
      }
      if (typeof meta.contactEmail === 'string') {
        const fromContact = extractEmail(meta.contactEmail);
        if (fromContact) return fromContact;
      }
      if (typeof meta.contact === 'string') {
        const fromContact = extractEmail(meta.contact);
        if (fromContact) return fromContact;
      }

      // Generic inspection of metadata values
      for (const val of Object.values(meta)) {
        if (typeof val === 'string') {
          const found = extractEmail(val);
          if (found) return found;
        }
      }
    }

    // 3. Check description
    if (opp.description) {
      const fromDesc = extractEmail(opp.description);
      if (fromDesc) return fromDesc;
    }

    return null;
  }
}
