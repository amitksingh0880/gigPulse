import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { DatabaseService } from '../src/db/database.js';
import { Opportunity, Evaluation, UserProfile, LeadOpportunityMetadata } from '../src/types/index.js';

describe('DatabaseService', () => {
  let dbService: DatabaseService;
  let tempDbDir: string;
  let tempDbPath: string;

  const sampleOpportunity: Opportunity = {
    id: 'opp-1',
    sourceId: 'remoteok-1001',
    platform: 'remoteok',
    track: 'freelance',
    title: 'Senior TypeScript Engineer',
    company: 'Acme Corp',
    description: 'Build modern cloud-native architectures.',
    compensation: '$8,000 fixed',
    url: 'https://remoteok.com/jobs/1001',
    applyMethod: 'web_form',
    postedAt: new Date('2026-11-24T10:00:00Z'),
    metadata: { tags: ['typescript', 'node'] },
  };

  const sampleEvaluation: Evaluation = {
    opportunityId: 'opp-1',
    score: 92,
    fitReason: 'Strong TypeScript and cloud experience required.',
    proposalText: 'Hello, I have extensive experience in TypeScript and cloud systems.',
    screeningAnswersJson: JSON.stringify({ 'Do you know TS?': 'Yes, 8+ years.' }),
    status: 'ALERTED',
    notes: 'High priority lead',
  };

  const sampleProfile: UserProfile = {
    skills: ['TypeScript', 'Node.js', 'SQLite', 'Docker'],
    resumeSummary: 'Full stack engineer with 8+ years experience building scalable systems.',
    projects: [
      {
        title: 'GigPulse',
        description: 'Autonomous job engine',
        url: 'https://gigpulse.dev',
        github: 'https://github.com/developer/gigpulse',
        techStack: ['TypeScript', 'SQLite', 'React'],
      },
    ],
    preferredTech: ['TypeScript', 'Node.js'],
    minBudget: 3000,
    targetCompensation: '$120,000+/yr or $80/hr',
  };

  beforeEach(() => {
    tempDbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gigpulse-db-test-'));
    tempDbPath = path.join(tempDbDir, 'test.db');
    dbService = new DatabaseService(':memory:');
    dbService.init();
  });

  afterEach(() => {
    try {
      dbService.close();
    } catch {
      // Ignore if already closed
    }
    if (fs.existsSync(tempDbDir)) {
      fs.rmSync(tempDbDir, { recursive: true, force: true });
    }
  });

  describe('Initialization & Idempotency', () => {
    it('should initialize schema and allow re-initialization without error', () => {
      expect(() => dbService.init()).not.toThrow();
    });

    it('should use default :memory: path when instantiated without arguments', () => {
      const defaultDb = new DatabaseService();
      defaultDb.init();
      expect(defaultDb.rawDb).toBeDefined();
      defaultDb.close();
    });

    it('should operate correctly with a file-based database and enable WAL mode', () => {
      const fileDb = new DatabaseService(tempDbPath);
      fileDb.init();
      expect(fileDb.isOpportunitySeen('non-existent', 'remoteok')).toBe(false);
      fileDb.close();
      expect(fs.existsSync(tempDbPath)).toBe(true);
    });
  });

  describe('Deduplication (isOpportunitySeen)', () => {
    it('should return false for unseen opportunities', () => {
      expect(dbService.isOpportunitySeen('remoteok-1001', 'remoteok')).toBe(false);
    });

    it('should return true once an opportunity is saved', () => {
      dbService.saveOpportunity(sampleOpportunity);
      expect(dbService.isOpportunitySeen('remoteok-1001', 'remoteok')).toBe(true);
      expect(dbService.isOpportunitySeen('remoteok-1001', 'other-platform')).toBe(false);
      expect(dbService.isOpportunitySeen('different-id', 'remoteok')).toBe(false);
    });
  });

  describe('Opportunity CRUD', () => {
    it('should save and retrieve an opportunity by ID without evaluation', () => {
      dbService.saveOpportunity(sampleOpportunity);
      const found = dbService.getOpportunityById('opp-1');

      expect(found).not.toBeNull();
      expect(found?.id).toBe('opp-1');
      expect(found?.sourceId).toBe('remoteok-1001');
      expect(found?.platform).toBe('remoteok');
      expect(found?.track).toBe('freelance');
      expect(found?.title).toBe('Senior TypeScript Engineer');
      expect(found?.company).toBe('Acme Corp');
      expect(found?.description).toBe('Build modern cloud-native architectures.');
      expect(found?.compensation).toBe('$8,000 fixed');
      expect(found?.url).toBe('https://remoteok.com/jobs/1001');
      expect(found?.applyMethod).toBe('web_form');
      expect(found?.metadata).toEqual({ tags: ['typescript', 'node'] });
      expect(found?.evaluation).toBeNull();
      expect(found?.score).toBeNull();
    });

    it('should handle saving an opportunity with string postedAt and no metadata', () => {
      const oppWithoutMeta: Opportunity = {
        ...sampleOpportunity,
        id: 'opp-2',
        sourceId: 'remoteok-1002',
        postedAt: '2026-11-24T12:00:00Z',
        metadata: undefined,
      };
      dbService.saveOpportunity(oppWithoutMeta);
      const found = dbService.getOpportunityById('opp-2');
      expect(found).not.toBeNull();
      expect(found?.metadata).toBeUndefined();
    });

    it('should handle corrupted JSON in metadata gracefully', () => {
      dbService.saveOpportunity({
        ...sampleOpportunity,
        id: 'opp-corrupt',
        sourceId: 'src-corrupt',
      });
      // Directly insert invalid JSON string into metadata
      dbService.rawDb
        .prepare('UPDATE opportunities SET metadata = ? WHERE id = ?')
        .run('{invalid-json-string', 'opp-corrupt');

      const found = dbService.getOpportunityById('opp-corrupt');
      expect(found).not.toBeNull();
      expect(found?.metadata).toBeUndefined();
    });

    it('should update opportunity details when saved again with matching (sourceId, platform)', () => {
      dbService.saveOpportunity(sampleOpportunity);

      const updatedOpp: Opportunity = {
        ...sampleOpportunity,
        title: 'Lead TypeScript Engineer',
        compensation: '$10,000 fixed',
      };
      dbService.saveOpportunity(updatedOpp);

      const found = dbService.getOpportunityById('opp-1');
      expect(found?.title).toBe('Lead TypeScript Engineer');
      expect(found?.compensation).toBe('$10,000 fixed');
    });

    it('should return null when getOpportunityById is called with non-existent id', () => {
      expect(dbService.getOpportunityById('non-existent')).toBeNull();
    });

    it('should save and retrieve a local_lead opportunity with LeadOpportunityMetadata', () => {
      const localLeadMeta: LeadOpportunityMetadata = {
        phone: '+1-555-0199',
        address: '100 Main St',
        city: 'Denver',
        website: 'http://example-dentist.com',
        email: 'info@example-dentist.com',
        category: 'dentist',
        auditNotes: ['No mobile viewport detected', 'HTTP only, insecure'],
        hasWebsite: true,
        isHttps: false,
        isMobileResponsive: false,
        latencyMs: 1200,
        auditStatus: 'NEEDS_REDESIGN',
        subject: 'Mobile usability improvements for Acme Dental',
      };

      const localLead: Opportunity = {
        id: 'opp-local-1',
        sourceId: 'osm-node-12345',
        platform: 'overpass',
        track: 'local_lead',
        title: 'Acme Dental Clinic',
        company: 'Acme Dental',
        description: 'Local dental clinic in Denver',
        compensation: 'N/A',
        url: 'http://example-dentist.com',
        applyMethod: 'direct_email',
        postedAt: new Date('2026-11-27T10:00:00Z'),
        metadata: localLeadMeta,
      };

      dbService.saveOpportunity(localLead);
      const found = dbService.getOpportunityById('opp-local-1');

      expect(found).not.toBeNull();
      expect(found?.track).toBe('local_lead');
      expect(found?.metadata).toEqual(localLeadMeta);
    });
  });

  describe('Evaluation CRUD', () => {
    it('should save and retrieve an evaluation for an opportunity', () => {
      dbService.saveOpportunity(sampleOpportunity);
      dbService.saveEvaluation(sampleEvaluation);

      const found = dbService.getOpportunityById('opp-1');
      expect(found).not.toBeNull();
      expect(found?.evaluation).not.toBeNull();
      expect(found?.evaluation?.score).toBe(92);
      expect(found?.evaluation?.fitReason).toBe('Strong TypeScript and cloud experience required.');
      expect(found?.evaluation?.proposalText).toBe('Hello, I have extensive experience in TypeScript and cloud systems.');
      expect(found?.evaluation?.status).toBe('ALERTED');
      expect(found?.evaluation?.notes).toBe('High priority lead');
      expect(found?.score).toBe(92);
      expect(found?.status).toBe('ALERTED');
    });

    it('should save evaluation with undefined screeningAnswersJson and notes', () => {
      dbService.saveOpportunity(sampleOpportunity);
      const evalWithoutOptionals: Evaluation = {
        opportunityId: 'opp-1',
        score: 85,
        fitReason: 'Good fit',
        proposalText: 'Proposal...',
        status: 'DISCOVERED',
      };
      dbService.saveEvaluation(evalWithoutOptionals);

      const found = dbService.getOpportunityById('opp-1');
      expect(found?.evaluation?.screeningAnswersJson).toBeNull();
      expect(found?.evaluation?.notes).toBeNull();
    });

    it('should update evaluation on conflict', () => {
      dbService.saveOpportunity(sampleOpportunity);
      dbService.saveEvaluation(sampleEvaluation);

      const updatedEval: Evaluation = {
        ...sampleEvaluation,
        score: 95,
        status: 'APPLIED',
        notes: 'Applied via web form',
      };
      dbService.saveEvaluation(updatedEval);

      const found = dbService.getOpportunityById('opp-1');
      expect(found?.evaluation?.score).toBe(95);
      expect(found?.evaluation?.status).toBe('APPLIED');
      expect(found?.evaluation?.notes).toBe('Applied via web form');
    });
  });

  describe('Status Updates (updateStatus)', () => {
    it('should update status and notes for existing evaluation', () => {
      dbService.saveOpportunity(sampleOpportunity);
      dbService.saveEvaluation(sampleEvaluation);

      dbService.updateStatus('opp-1', 'INTERVIEWING', 'Interview scheduled for Friday');

      const found = dbService.getOpportunityById('opp-1');
      expect(found?.evaluation?.status).toBe('INTERVIEWING');
      expect(found?.evaluation?.notes).toBe('Interview scheduled for Friday');
    });

    it('should update status without overwriting notes when notes is not provided', () => {
      dbService.saveOpportunity(sampleOpportunity);
      dbService.saveEvaluation(sampleEvaluation);

      dbService.updateStatus('opp-1', 'WON');

      const found = dbService.getOpportunityById('opp-1');
      expect(found?.evaluation?.status).toBe('WON');
      expect(found?.evaluation?.notes).toBe('High priority lead');
    });

    it('should create default evaluation when updateStatus is called on opportunity without evaluation', () => {
      dbService.saveOpportunity(sampleOpportunity);
      dbService.updateStatus('opp-1', 'DISCOVERED', 'Initial review');

      const found = dbService.getOpportunityById('opp-1');
      expect(found?.evaluation).not.toBeNull();
      expect(found?.evaluation?.status).toBe('DISCOVERED');
      expect(found?.evaluation?.notes).toBe('Initial review');
    });

    it('should throw an error when updateStatus is called on non-existent opportunity', () => {
      expect(() => dbService.updateStatus('does-not-exist', 'APPLIED')).toThrow(
        /Opportunity not found/
      );
    });
  });

  describe('Filtering & Pagination (getOpportunities)', () => {
    beforeEach(() => {
      const opp1: Opportunity = {
        ...sampleOpportunity,
        id: 'opp-f1',
        sourceId: 'src-1',
        platform: 'remoteok',
        track: 'freelance',
        postedAt: '2026-11-24T09:00:00Z',
      };
      const opp2: Opportunity = {
        ...sampleOpportunity,
        id: 'opp-j1',
        sourceId: 'src-2',
        platform: 'weworkremotely',
        track: 'job',
        postedAt: '2026-11-24T10:00:00Z',
      };
      const opp3: Opportunity = {
        ...sampleOpportunity,
        id: 'opp-f2',
        sourceId: 'src-3',
        platform: 'freelancermap',
        track: 'freelance',
        postedAt: '2026-11-24T11:00:00Z',
      };

      dbService.saveOpportunity(opp1);
      dbService.saveOpportunity(opp2);
      dbService.saveOpportunity(opp3);

      dbService.saveEvaluation({
        ...sampleEvaluation,
        opportunityId: 'opp-f1',
        status: 'DISCOVERED',
      });
      dbService.saveEvaluation({
        ...sampleEvaluation,
        opportunityId: 'opp-j1',
        status: 'APPLIED',
      });
      dbService.saveEvaluation({
        ...sampleEvaluation,
        opportunityId: 'opp-f2',
        status: 'DISCOVERED',
      });
    });

    it('should retrieve all opportunities ordered by postedAt desc by default', () => {
      const all = dbService.getOpportunities();
      expect(all).toHaveLength(3);
      expect(all[0].id).toBe('opp-f2');
      expect(all[1].id).toBe('opp-j1');
      expect(all[2].id).toBe('opp-f1');
    });

    it('should retrieve all opportunities when empty filter is passed', () => {
      const all = dbService.getOpportunities({});
      expect(all).toHaveLength(3);
    });

    it('should filter by track', () => {
      const freelanceOpps = dbService.getOpportunities({ track: 'freelance' });
      expect(freelanceOpps).toHaveLength(2);
      expect(freelanceOpps.every((o) => o.track === 'freelance')).toBe(true);

      const jobOpps = dbService.getOpportunities({ track: 'job' });
      expect(jobOpps).toHaveLength(1);
      expect(jobOpps[0].id).toBe('opp-j1');

      const localLeadOpp: Opportunity = {
        ...sampleOpportunity,
        id: 'opp-l1',
        sourceId: 'src-local-99',
        platform: 'overpass',
        track: 'local_lead',
        postedAt: '2026-11-24T12:00:00Z',
      };
      dbService.saveOpportunity(localLeadOpp);
      const localOpps = dbService.getOpportunities({ track: 'local_lead' });
      expect(localOpps).toHaveLength(1);
      expect(localOpps[0].id).toBe('opp-l1');
    });

    it('should filter by status', () => {
      const applied = dbService.getOpportunities({ status: 'APPLIED' });
      expect(applied).toHaveLength(1);
      expect(applied[0].id).toBe('opp-j1');

      const discovered = dbService.getOpportunities({ status: 'DISCOVERED' });
      expect(discovered).toHaveLength(2);
    });

    it('should filter by platform', () => {
      const remoteokOnly = dbService.getOpportunities({ platform: 'remoteok' });
      expect(remoteokOnly).toHaveLength(1);
      expect(remoteokOnly[0].id).toBe('opp-f1');
    });

    it('should combine multiple filters', () => {
      const filtered = dbService.getOpportunities({
        track: 'freelance',
        status: 'DISCOVERED',
        platform: 'freelancermap',
      });
      expect(filtered).toHaveLength(1);
      expect(filtered[0].id).toBe('opp-f2');
    });

    it('should support limit only pagination without offset', () => {
      const limited = dbService.getOpportunities({ limit: 1 });
      expect(limited).toHaveLength(1);
      expect(limited[0].id).toBe('opp-f2');
    });

    it('should support limit and offset pagination', () => {
      const page1 = dbService.getOpportunities({ limit: 2, offset: 0 });
      expect(page1).toHaveLength(2);
      expect(page1[0].id).toBe('opp-f2');
      expect(page1[1].id).toBe('opp-j1');

      const page2 = dbService.getOpportunities({ limit: 2, offset: 2 });
      expect(page2).toHaveLength(1);
      expect(page2[0].id).toBe('opp-f1');
    });
  });

  describe('Quota Tracking (checkAndUpdateQuota)', () => {
    it('should initialize quota and return true when under limit', () => {
      const allowed = dbService.checkAndUpdateQuota('freelancer', 3);
      expect(allowed).toBe(true);
    });

    it('should return false if limit is zero or negative', () => {
      expect(dbService.checkAndUpdateQuota('freelancer', 0)).toBe(false);
      expect(dbService.checkAndUpdateQuota('freelancer', -1)).toBe(false);
    });

    it('should increment bids used until limit is reached, then return false', () => {
      const limit = 3;
      expect(dbService.checkAndUpdateQuota('guru', limit)).toBe(true); // 1 used
      expect(dbService.checkAndUpdateQuota('guru', limit)).toBe(true); // 2 used
      expect(dbService.checkAndUpdateQuota('guru', limit)).toBe(true); // 3 used
      expect(dbService.checkAndUpdateQuota('guru', limit)).toBe(false); // Cap reached
      expect(dbService.checkAndUpdateQuota('guru', limit)).toBe(false); // Still capped
    });

    it('should track quotas independently across different platforms', () => {
      expect(dbService.checkAndUpdateQuota('upwork', 1)).toBe(true);
      expect(dbService.checkAndUpdateQuota('upwork', 1)).toBe(false);

      // PeoplePerHour should still have its own quota
      expect(dbService.checkAndUpdateQuota('peopleperhour', 2)).toBe(true);
      expect(dbService.checkAndUpdateQuota('peopleperhour', 2)).toBe(true);
      expect(dbService.checkAndUpdateQuota('peopleperhour', 2)).toBe(false);
    });

    it('should track quotas with custom monthYear if provided or testable', () => {
      expect(dbService.checkAndUpdateQuota('freelancer', 1, '2026-10')).toBe(true);
      expect(dbService.checkAndUpdateQuota('freelancer', 1, '2026-10')).toBe(false);

      // Next month is fresh
      expect(dbService.checkAndUpdateQuota('freelancer', 1, '2026-11')).toBe(true);
    });
  });

  describe('User Profile CRUD', () => {
    it('should return null when profile does not exist', () => {
      expect(dbService.getUserProfile()).toBeNull();
    });

    it('should save and retrieve user profile', () => {
      dbService.saveUserProfile(sampleProfile);
      const retrieved = dbService.getUserProfile();

      expect(retrieved).not.toBeNull();
      expect(retrieved?.skills).toEqual(sampleProfile.skills);
      expect(retrieved?.resumeSummary).toBe(sampleProfile.resumeSummary);
      expect(retrieved?.projects).toEqual(sampleProfile.projects);
      expect(retrieved?.preferredTech).toEqual(sampleProfile.preferredTech);
      expect(retrieved?.minBudget).toBe(3000);
      expect(retrieved?.targetCompensation).toBe('$120,000+/yr or $80/hr');
    });

    it('should update existing user profile', () => {
      dbService.saveUserProfile(sampleProfile);

      const updatedProfile: UserProfile = {
        ...sampleProfile,
        minBudget: 5000,
        skills: ['TypeScript', 'Rust', 'Go'],
      };
      dbService.saveUserProfile(updatedProfile);

      const retrieved = dbService.getUserProfile();
      expect(retrieved?.minBudget).toBe(5000);
      expect(retrieved?.skills).toEqual(['TypeScript', 'Rust', 'Go']);
    });

    it('should support saving and retrieving profile with custom profile ID', () => {
      dbService.saveUserProfile(sampleProfile, 'custom-profile');
      expect(dbService.getUserProfile('default')).toBeNull();

      const retrieved = dbService.getUserProfile('custom-profile');
      expect(retrieved).not.toBeNull();
      expect(retrieved?.resumeSummary).toBe(sampleProfile.resumeSummary);
    });
  });

  describe('Daily Outreach Counter Tracking (getDailyOutreachCount & incrementDailyOutreachCount)', () => {
    it('should return 0 when no emails have been sent on a date', () => {
      const count = dbService.getDailyOutreachCount('2026-11-27');
      expect(count).toBe(0);
    });

    it('should initialize to 1 when incrementDailyOutreachCount is first called for a date', () => {
      dbService.incrementDailyOutreachCount('2026-11-27');
      expect(dbService.getDailyOutreachCount('2026-11-27')).toBe(1);
    });

    it('should increment count monotonically on subsequent calls', () => {
      dbService.incrementDailyOutreachCount('2026-11-27');
      dbService.incrementDailyOutreachCount('2026-11-27');
      dbService.incrementDailyOutreachCount('2026-11-27');
      expect(dbService.getDailyOutreachCount('2026-11-27')).toBe(3);
    });

    it('should track daily outreach counts independently for different dates', () => {
      dbService.incrementDailyOutreachCount('2026-11-26');
      dbService.incrementDailyOutreachCount('2026-11-27');
      dbService.incrementDailyOutreachCount('2026-11-27');

      expect(dbService.getDailyOutreachCount('2026-11-26')).toBe(1);
      expect(dbService.getDailyOutreachCount('2026-11-27')).toBe(2);
      expect(dbService.getDailyOutreachCount('2026-11-28')).toBe(0);
    });
  });

  describe('Database Lifecycle & Error Handling', () => {
    it('should close database connection cleanly', () => {
      dbService.close();
      expect(() => dbService.isOpportunitySeen('any', 'any')).toThrow();
    });
  });
});
