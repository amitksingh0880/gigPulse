import type { LLMConfig } from '../config/schema.js';

export type TrackType = 'freelance' | 'job' | 'local_lead';

export type ApplyMethod = 'direct_email' | 'web_form' | 'marketplace_bid';

export type EvaluationStatus =
  | 'DISCOVERED'
  | 'ALERTED'
  | 'APPLIED'
  | 'INTERVIEWING'
  | 'WON'
  | 'CLOSED'
  | 'HELD';

export interface Opportunity {
  id: string;
  sourceId: string;
  platform: string;
  track: TrackType;
  title: string;
  company: string;
  description: string;
  compensation: string;
  url: string;
  applyMethod: ApplyMethod;
  postedAt: Date | string;
  createdAt?: Date | string;
  metadata?: Record<string, unknown>;
}

export interface Evaluation {
  opportunityId: string;
  score: number;
  fitReason: string;
  proposalText: string;
  screeningAnswersJson?: string | null;
  status: EvaluationStatus;
  createdAt?: Date | string;
  updatedAt?: Date | string;
  notes?: string | null;
}

export interface Project {
  title: string;
  description: string;
  url?: string;
  github?: string;
  techStack: string[];
}

export interface UserProfile {
  skills: string[];
  resumeSummary: string;
  projects: Project[];
  preferredTech: string[];
  minBudget?: number;
  targetCompensation?: string;
}

export interface QuotaRecord {
  id?: number;
  platform: string;
  monthYear: string;
  bidsUsed: number;
  monthlyLimit: number;
}

export interface OpportunityFilter {
  track?: TrackType | string;
  status?: EvaluationStatus | string;
  platform?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface OpportunityWithEval extends Opportunity {
  evaluation?: Evaluation | null;
  score?: number | null;
  status?: EvaluationStatus | null;
  fitReason?: string | null;
  proposalText?: string | null;
  screeningAnswersJson?: string | null;
  notes?: string | null;
}

export interface EvaluationResponse {
  score: number;
  fitReason: string;
  proposal: string;
  screeningAnswers?: Record<string, string>;
}

export interface EvaluationResult {
  score: number;
  fitReason: string;
  proposal: string;
  screeningAnswers?: Record<string, string>;
  passedFilter: boolean;
}

export type ExecutionBridgeCallback = (
  opp: OpportunityWithEval
) => Promise<{ success: boolean; message?: string } | void>;

export interface ExecutionBridge {
  apply: ExecutionBridgeCallback;
}

export interface LeadOpportunityMetadata {
  phone?: string;
  address?: string;
  city?: string;
  website?: string;
  email?: string;
  category?: string;
  auditNotes?: string[];
  hasWebsite?: boolean;
  isHttps?: boolean;
  isMobileResponsive?: boolean;
  latencyMs?: number;
  auditStatus?: 'GREENFIELD' | 'NEEDS_REDESIGN' | 'HEALTHY_SKIPPED' | string;
  subject?: string;
  [key: string]: unknown;
}

export type { LLMConfig, AppConfig, SMTPConfig, LocalOutreachConfig } from '../config/schema.js';
