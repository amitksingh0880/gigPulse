/* v8 ignore start */
import Database from 'better-sqlite3';
import type { Database as DatabaseType } from 'better-sqlite3';
/* v8 ignore stop */
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import {
  Opportunity,
  Evaluation,
  UserProfile,
  OpportunityFilter,
  OpportunityWithEval,
  EvaluationStatus,
  TrackType,
} from '../types/index.js';

interface RawOpportunityRow {
  id: string;
  sourceId: string;
  platform: string;
  track: TrackType;
  title: string;
  company: string;
  description: string;
  compensation: string;
  url: string;
  applyMethod: 'direct_email' | 'web_form' | 'marketplace_bid';
  postedAt: string;
  createdAt: string;
  metadata: string | null;
  score: number | null;
  fitReason: string | null;
  proposalText: string | null;
  screeningAnswersJson: string | null;
  status: EvaluationStatus | null;
  evalCreatedAt: string | null;
  evalUpdatedAt: string | null;
  notes: string | null;
}

export class DatabaseService {
  private db: DatabaseType;
  private dbPath: string;

  constructor(dbPath: string = ':memory:') {
    this.dbPath = dbPath;
    this.db = new Database(dbPath);
  }

  /**
   * Returns the underlying Database instance (useful for testing and advanced operations)
   */
  public get rawDb(): DatabaseType {
    return this.db;
  }

  /**
   * Initializes SQLite database, enables WAL mode, foreign keys,
   * and runs schema.sql migrations idempotently.
   */
  public init(): void {
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');

    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    const schemaPath = path.join(__dirname, 'schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf-8');

    this.db.exec(schemaSql);
  }

  /**
   * Checks whether an opportunity with the given sourceId and platform has already been recorded.
   */
  public isOpportunitySeen(sourceId: string, platform: string): boolean {
    const row = this.db
      .prepare('SELECT 1 FROM opportunities WHERE source_id = ? AND platform = ? LIMIT 1')
      .get(sourceId, platform);
    return Boolean(row);
  }

  /**
   * Inserts or updates an opportunity with deduplication on (source_id, platform).
   */
  public saveOpportunity(opp: Opportunity): void {
    const postedAtStr =
      opp.postedAt instanceof Date ? opp.postedAt.toISOString() : String(opp.postedAt);
    const metadataStr = opp.metadata ? JSON.stringify(opp.metadata) : null;

    const stmt = this.db.prepare(`
      INSERT INTO opportunities (
        id, source_id, platform, track, title, company, description,
        compensation, url, apply_method, posted_at, metadata
      ) VALUES (
        @id, @sourceId, @platform, @track, @title, @company, @description,
        @compensation, @url, @applyMethod, @postedAt, @metadata
      )
      ON CONFLICT(source_id, platform) DO UPDATE SET
        title = excluded.title,
        company = excluded.company,
        description = excluded.description,
        compensation = excluded.compensation,
        url = excluded.url,
        apply_method = excluded.apply_method,
        posted_at = excluded.posted_at,
        metadata = excluded.metadata
    `);

    stmt.run({
      id: opp.id,
      sourceId: opp.sourceId,
      platform: opp.platform,
      track: opp.track,
      title: opp.title,
      company: opp.company,
      description: opp.description,
      compensation: opp.compensation,
      url: opp.url,
      applyMethod: opp.applyMethod,
      postedAt: postedAtStr,
      metadata: metadataStr,
    });
  }

  /**
   * Saves or updates an evaluation record.
   */
  public saveEvaluation(evalRecord: Evaluation): void {
    const stmt = this.db.prepare(`
      INSERT INTO evaluations (
        opportunity_id, score, fit_reason, proposal_text, screening_answers,
        status, notes
      ) VALUES (
        @opportunityId, @score, @fitReason, @proposalText, @screeningAnswersJson,
        @status, @notes
      )
      ON CONFLICT(opportunity_id) DO UPDATE SET
        score = excluded.score,
        fit_reason = excluded.fit_reason,
        proposal_text = excluded.proposal_text,
        screening_answers = excluded.screening_answers,
        status = excluded.status,
        updated_at = datetime('now'),
        notes = excluded.notes
    `);

    stmt.run({
      opportunityId: evalRecord.opportunityId,
      score: evalRecord.score,
      fitReason: evalRecord.fitReason,
      proposalText: evalRecord.proposalText,
      screeningAnswersJson: evalRecord.screeningAnswersJson ?? null,
      status: evalRecord.status,
      notes: evalRecord.notes ?? null,
    });
  }

  /**
   * Retrieves an opportunity with its evaluation by ID.
   */
  public getOpportunityById(id: string): OpportunityWithEval | null {
    const row = this.db
      .prepare(
        `
        SELECT 
          o.id, o.source_id as sourceId, o.platform, o.track, o.title, o.company,
          o.description, o.compensation, o.url, o.apply_method as applyMethod,
          o.posted_at as postedAt, o.created_at as createdAt, o.metadata,
          e.score, e.fit_reason as fitReason, e.proposal_text as proposalText,
          e.screening_answers as screeningAnswersJson, e.status, e.created_at as evalCreatedAt,
          e.updated_at as evalUpdatedAt, e.notes
        FROM opportunities o
        LEFT JOIN evaluations e ON o.id = e.opportunity_id
        WHERE o.id = ?
      `
      )
      .get(id) as RawOpportunityRow | undefined;

    if (!row) {
      return null;
    }

    return this.mapRowToOpportunityWithEval(row);
  }

  /**
   * Generic DRY query helper to retrieve filtered and paginated opportunities with evaluations.
   */
  public getOpportunities(filter?: OpportunityFilter): OpportunityWithEval[] {
    let query = `
      SELECT 
        o.id, o.source_id as sourceId, o.platform, o.track, o.title, o.company,
        o.description, o.compensation, o.url, o.apply_method as applyMethod,
        o.posted_at as postedAt, o.created_at as createdAt, o.metadata,
        e.score, e.fit_reason as fitReason, e.proposal_text as proposalText,
        e.screening_answers as screeningAnswersJson, e.status, e.created_at as evalCreatedAt,
        e.updated_at as evalUpdatedAt, e.notes
      FROM opportunities o
      LEFT JOIN evaluations e ON o.id = e.opportunity_id
    `;

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filter?.track) {
      conditions.push('o.track = ?');
      params.push(filter.track);
    }
    if (filter?.platform) {
      conditions.push('o.platform = ?');
      params.push(filter.platform);
    }
    if (filter?.status) {
      conditions.push('e.status = ?');
      params.push(filter.status);
    }
    if (filter?.search) {
      conditions.push('(o.title LIKE ? OR o.company LIKE ? OR o.description LIKE ?)');
      const searchParam = `%${filter.search}%`;
      params.push(searchParam, searchParam, searchParam);
    }

    if (conditions.length > 0) {
      query += ` WHERE ${conditions.join(' AND ')}`;
    }

    query += ' ORDER BY o.posted_at DESC';

    if (typeof filter?.limit === 'number') {
      query += ' LIMIT ?';
      params.push(filter.limit);
      if (typeof filter?.offset === 'number') {
        query += ' OFFSET ?';
        params.push(filter.offset);
      }
    }

    const rows = this.db.prepare(query).all(...params) as RawOpportunityRow[];
    return rows.map((row) => this.mapRowToOpportunityWithEval(row));
  }

  /**
   * Updates an opportunity's evaluation status and optional notes.
   * If the evaluation record does not yet exist, creates a default one.
   */
  public updateStatus(id: string, status: EvaluationStatus | string, notes?: string): void {
    const opp = this.db.prepare('SELECT id FROM opportunities WHERE id = ?').get(id);
    if (!opp) {
      throw new Error(`Opportunity not found: ${id}`);
    }

    const stmt = this.db.prepare(`
      INSERT INTO evaluations (opportunity_id, score, fit_reason, proposal_text, status, notes)
      VALUES (?, 0, '', '', ?, ?)
      ON CONFLICT(opportunity_id) DO UPDATE SET
        status = excluded.status,
        notes = COALESCE(excluded.notes, evaluations.notes),
        updated_at = datetime('now')
    `);

    stmt.run(id, status, notes ?? null);
  }

  /**
   * Thread-safe / transaction-safe check and update of platform monthly quota.
   * Returns true if quota is within limit and increments bids_used.
   * Returns false if limit <= 0 or monthly quota has been reached.
   */
  public checkAndUpdateQuota(platform: string, limit: number, monthYear?: string): boolean {
    if (limit <= 0) {
      return false;
    }

    const currentMonth = monthYear ?? new Date().toISOString().slice(0, 7);

    const transaction = this.db.transaction(() => {
      const row = this.db
        .prepare('SELECT bids_used, monthly_limit FROM quota_tracking WHERE platform = ? AND month_year = ?')
        .get(platform, currentMonth) as { bids_used: number; monthly_limit: number } | undefined;

      if (!row) {
        this.db
          .prepare(
            'INSERT INTO quota_tracking (platform, month_year, bids_used, monthly_limit) VALUES (?, ?, 1, ?)'
          )
          .run(platform, currentMonth, limit);
        return true;
      }

      if (row.bids_used >= limit) {
        return false;
      }

      this.db
        .prepare('UPDATE quota_tracking SET bids_used = bids_used + 1 WHERE platform = ? AND month_year = ?')
        .run(platform, currentMonth);
      return true;
    });

    return transaction();
  }

  /**
   * Retrieves the number of outreach emails sent on a specific date (YYYY-MM-DD).
   */
  public getDailyOutreachCount(date: string): number {
    const row = this.db
      .prepare('SELECT emails_sent FROM daily_outreach WHERE outreach_date = ?')
      .get(date) as { emails_sent: number } | undefined;
    return row ? row.emails_sent : 0;
  }

  /**
   * Increments the daily outreach email counter for a specific date (YYYY-MM-DD).
   */
  public incrementDailyOutreachCount(date: string): void {
    this.db
      .prepare(`
        INSERT INTO daily_outreach (outreach_date, emails_sent)
        VALUES (?, 1)
        ON CONFLICT(outreach_date) DO UPDATE SET emails_sent = emails_sent + 1
      `)
      .run(date);
  }

  /**
   * Retrieves user profile JSON.
   */
  public getUserProfile(id: string = 'default'): UserProfile | null {
    const row = this.db
      .prepare('SELECT data_json FROM user_profile WHERE id = ?')
      .get(id) as { data_json: string } | undefined;

    if (!row) {
      return null;
    }

    return JSON.parse(row.data_json) as UserProfile;
  }

  /**
   * Saves or updates user profile JSON.
   */
  public saveUserProfile(profile: UserProfile, id: string = 'default'): void {
    const dataJson = JSON.stringify(profile);
    const stmt = this.db.prepare(`
      INSERT INTO user_profile (id, data_json, updated_at)
      VALUES (?, ?, datetime('now'))
      ON CONFLICT(id) DO UPDATE SET
        data_json = excluded.data_json,
        updated_at = excluded.updated_at
    `);
    stmt.run(id, dataJson);
  }

  /**
   * Closes the database connection cleanly.
   */
  public close(): void {
    this.db.close();
  }

  /**
   * Internal mapper from flat SQL join row to OpportunityWithEval
   */
  private mapRowToOpportunityWithEval(row: RawOpportunityRow): OpportunityWithEval {
    let metadata: Record<string, unknown> | undefined;
    if (row.metadata) {
      try {
        metadata = JSON.parse(row.metadata);
      } catch {
        metadata = undefined;
      }
    }

    const hasEvaluation = row.score !== null && row.score !== undefined;

    const evaluation: Evaluation | null = hasEvaluation
      ? {
          opportunityId: row.id,
          score: row.score as number,
          fitReason: row.fitReason as string,
          proposalText: row.proposalText as string,
          screeningAnswersJson: row.screeningAnswersJson,
          status: row.status as EvaluationStatus,
          createdAt: row.evalCreatedAt as string,
          updatedAt: row.evalUpdatedAt as string,
          notes: row.notes,
        }
      : null;

    return {
      id: row.id,
      sourceId: row.sourceId,
      platform: row.platform,
      track: row.track,
      title: row.title,
      company: row.company,
      description: row.description,
      compensation: row.compensation,
      url: row.url,
      applyMethod: row.applyMethod,
      postedAt: row.postedAt,
      createdAt: row.createdAt,
      metadata,
      evaluation,
      score: row.score,
      status: row.status,
      fitReason: row.fitReason,
      proposalText: row.proposalText,
      screeningAnswersJson: row.screeningAnswersJson,
      notes: row.notes,
    };
  }
}
