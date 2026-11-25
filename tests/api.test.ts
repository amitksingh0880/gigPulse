import { describe, it, expect, beforeEach } from 'vitest';
import { DatabaseService } from '../src/db/database.js';
import { Opportunity, Evaluation, UserProfile, OpportunityWithEval } from '../src/types/index.js';
import {
  handleGetOpportunities,
  handleUpdateStatus,
  handleExportCsv,
  handleGetProfile,
  handleUpdateProfile,
  handleApiRequest,
  formatOpportunitiesCsv,
} from '../src/server/index.js';

interface ApiResponse {
  success?: boolean;
  error?: string;
  opportunities?: OpportunityWithEval[];
  total?: number;
  count?: number;
  limit?: number;
  offset?: number;
  id?: string;
  status?: string;
  notes?: string | null;
  profile?: UserProfile;
}

describe('Server API & Excel Export Suite', () => {
  let db: DatabaseService;

  const mockOpportunity1: Opportunity = {
    id: 'opp-101',
    sourceId: 'remoteok-101',
    platform: 'remoteok',
    track: 'freelance',
    title: 'Senior TypeScript Architect, Cloud Systems',
    company: 'Acme "Global" Inc.',
    description: 'Looking for a TS expert.\nMust have Docker experience.',
    compensation: '$120/hr',
    url: 'https://remoteok.com/jobs/101',
    applyMethod: 'direct_email',
    postedAt: new Date('2026-11-20T10:00:00Z'),
  };

  const mockEval1: Evaluation = {
    opportunityId: 'opp-101',
    score: 95,
    fitReason: 'Perfect TypeScript stack match,\nwith senior experience.',
    proposalText: 'Dear Client,\nI would love to help you build "rock-solid" cloud architectures.',
    screeningAnswersJson: JSON.stringify({ question: 'Available?', answer: 'Yes, immediately.' }),
    status: 'ALERTED',
    notes: 'Prioritize this client, very high rate.',
  };

  const mockOpportunity2: Opportunity = {
    id: 'opp-102',
    sourceId: 'hn-202',
    platform: 'hackernews',
    track: 'job',
    title: 'Full Stack Python & React Developer',
    company: 'StartupLabs',
    description: 'Full-time remote position.',
    compensation: '$140,000/yr',
    url: 'https://news.ycombinator.com/item?id=202',
    applyMethod: 'web_form',
    postedAt: new Date('2026-11-22T14:30:00Z'),
  };

  const mockEval2: Evaluation = {
    opportunityId: 'opp-102',
    score: 72,
    fitReason: 'Good React skills, secondary Python.',
    proposalText: 'Hi team, applying for the developer position.',
    status: 'DISCOVERED',
  };

  beforeEach(() => {
    db = new DatabaseService(':memory:');
    db.init();

    db.saveOpportunity(mockOpportunity1);
    db.saveEvaluation(mockEval1);

    db.saveOpportunity(mockOpportunity2);
    db.saveEvaluation(mockEval2);
  });

  describe('CSV / Excel Exporter', () => {
    it('formats opportunities with complete 15 columns and escaping', () => {
      const opps = db.getOpportunities();
      const csv = formatOpportunitiesCsv(opps);

      const lines = csv.trim().split('\r\n');
      expect(lines[0]).toBe(
        'Title,Platform,Track,Company,ApplyMethod,Compensation,Status,Score,FitReason,Url,PostedAt,CreatedAt,UpdatedAt,ProposalText,Notes'
      );
      expect(lines.length).toBeGreaterThan(1);

      // Verify quotes escaping
      expect(csv).toContain('Acme ""Global"" Inc.');
      // Verify multiline escaping
      expect(csv).toContain('"Dear Client,\nI would love to help you build ""rock-solid"" cloud architectures."');
    });

    it('handles empty opportunities list', () => {
      const csv = formatOpportunitiesCsv([]);
      const lines = csv.trim().split('\r\n');
      expect(lines.length).toBe(1);
      expect(lines[0]).toContain('Title,Platform,Track');
    });

    it('formats opportunities where eval fields are nested on evaluation property only', () => {
      const oppWithNestedEval: OpportunityWithEval = {
        id: 'opp-nested',
        sourceId: 'nested-1',
        platform: 'custom',
        track: 'freelance',
        title: 'Nested Job',
        company: 'Nested Co',
        description: 'Nested test',
        compensation: '$90k',
        url: 'https://example.com/nested',
        applyMethod: 'web_form',
        postedAt: undefined as unknown as string,
        createdAt: undefined,
        evaluation: {
          opportunityId: 'opp-nested',
          score: 88,
          fitReason: 'Nested fit reason',
          proposalText: 'Nested proposal text',
          status: 'INTERVIEWING',
          updatedAt: '2026-11-24T15:00:00Z',
          notes: 'Nested note',
        },
      };

      const csv = formatOpportunitiesCsv([oppWithNestedEval]);
      expect(csv).toContain('INTERVIEWING');
      expect(csv).toContain('88');
      expect(csv).toContain('Nested fit reason');
      expect(csv).toContain('Nested proposal text');
      expect(csv).toContain('Nested note');
    });

    it('handles opportunities with null evaluations and notes', () => {
      const oppWithoutEval: Opportunity = {
        id: 'opp-none',
        sourceId: 'none-1',
        platform: 'custom',
        track: 'freelance',
        title: 'Plain Job',
        company: 'Simple Co',
        description: 'No eval yet',
        compensation: 'Negotiable',
        url: 'https://example.com',
        applyMethod: 'marketplace_bid',
        postedAt: '2026-11-23T00:00:00Z',
      };
      db.saveOpportunity(oppWithoutEval);

      const opps = db.getOpportunities({ platform: 'custom' });
      const csv = formatOpportunitiesCsv(opps);
      expect(csv).toContain('Plain Job,custom,freelance,Simple Co,marketplace_bid,Negotiable,,,,https://example.com');
    });

    it('formats opportunities with Date objects for postedAt, createdAt, and updatedAt', () => {
      const oppWithDates = {
        id: 'opp-dates',
        sourceId: 'dates-1',
        platform: 'custom',
        track: 'job' as const,
        title: 'Dated Job',
        company: 'Date Co',
        description: 'Dates test',
        compensation: '$100k',
        url: 'https://example.com/dates',
        applyMethod: 'direct_email' as const,
        postedAt: new Date('2026-11-24T12:00:00Z'),
        createdAt: new Date('2026-11-24T12:30:00Z'),
        score: 0,
        fitReason: 'Zero score test',
        proposalText: '',
        status: 'DISCOVERED' as const,
        evaluation: {
          opportunityId: 'opp-dates',
          score: 0,
          fitReason: 'Zero score test',
          proposalText: '',
          status: 'DISCOVERED' as const,
          createdAt: new Date('2026-11-24T12:35:00Z'),
          updatedAt: new Date('2026-11-24T12:40:00Z'),
        },
      };

      const csv = formatOpportunitiesCsv([oppWithDates]);
      expect(csv).toContain('2026-11-24T12:00:00.000Z');
      expect(csv).toContain('2026-11-24T12:30:00.000Z');
      expect(csv).toContain('2026-11-24T12:40:00.000Z');
    });
  });

  describe('GET /api/opportunities', () => {
    it('returns all opportunities with evaluations', async () => {
      const req = new Request('http://localhost:3000/api/opportunities');
      const res = await handleGetOpportunities(req, db);

      expect(res.status).toBe(200);
      const json = (await res.json()) as ApiResponse;
      expect(json.success).toBe(true);
      expect(json.opportunities?.length).toBe(2);
      expect(json.total).toBe(2);
    });

    it('filters by track (freelance / job)', async () => {
      const req = new Request('http://localhost:3000/api/opportunities?track=freelance');
      const res = await handleGetOpportunities(req, db);
      const json = (await res.json()) as ApiResponse;

      expect(json.opportunities?.length).toBe(1);
      expect(json.opportunities?.[0].id).toBe('opp-101');
    });

    it('ignores track filter when set to all', async () => {
      const req = new Request('http://localhost:3000/api/opportunities?track=all');
      const res = await handleGetOpportunities(req, db);
      const json = (await res.json()) as ApiResponse;

      expect(json.opportunities?.length).toBe(2);
    });

    it('filters by platform', async () => {
      const req = new Request('http://localhost:3000/api/opportunities?platform=hackernews');
      const res = await handleGetOpportunities(req, db);
      const json = (await res.json()) as ApiResponse;

      expect(json.opportunities?.length).toBe(1);
      expect(json.opportunities?.[0].platform).toBe('hackernews');
    });

    it('filters by status', async () => {
      const req = new Request('http://localhost:3000/api/opportunities?status=ALERTED');
      const res = await handleGetOpportunities(req, db);
      const json = (await res.json()) as ApiResponse;

      expect(json.opportunities?.length).toBe(1);
      expect(json.opportunities?.[0].status).toBe('ALERTED');
    });

    it('filters by search keyword', async () => {
      const req = new Request('http://localhost:3000/api/opportunities?search=Docker');
      const res = await handleGetOpportunities(req, db);
      const json = (await res.json()) as ApiResponse;

      expect(json.opportunities?.length).toBe(1);
      expect(json.opportunities?.[0].id).toBe('opp-101');
    });

    it('supports pagination with limit and offset', async () => {
      const req = new Request('http://localhost:3000/api/opportunities?limit=1&offset=1');
      const res = await handleGetOpportunities(req, db);
      const json = (await res.json()) as ApiResponse;

      expect(json.opportunities?.length).toBe(1);
      expect(json.limit).toBe(1);
      expect(json.offset).toBe(1);
    });

    it('ignores invalid numeric strings for limit and offset', async () => {
      const req = new Request('http://localhost:3000/api/opportunities?limit=abc&offset=xyz');
      const res = await handleGetOpportunities(req, db);
      const json = (await res.json()) as ApiResponse;

      expect(json.opportunities?.length).toBe(2);
      expect(json.limit).toBeUndefined();
      expect(json.offset).toBeUndefined();
    });

    it('handles non-Error thrown during getOpportunities', async () => {
      const brokenDb = {
        getOpportunities: () => {
          throw 'String error thrown';
        },
      } as unknown as DatabaseService;

      const req = new Request('http://localhost:3000/api/opportunities');
      const res = await handleGetOpportunities(req, brokenDb);

      expect(res.status).toBe(500);
      const json = (await res.json()) as ApiResponse;
      expect(json.error).toBe('Failed to retrieve opportunities');
    });

    it('handles database errors gracefully', async () => {
      const brokenDb = {
        getOpportunities: () => {
          throw new Error('Database disk error');
        },
      } as unknown as DatabaseService;

      const req = new Request('http://localhost:3000/api/opportunities');
      const res = await handleGetOpportunities(req, brokenDb);

      expect(res.status).toBe(500);
      const json = (await res.json()) as ApiResponse;
      expect(json.error).toBe('Database disk error');
    });
  });

  describe('POST /api/opportunities/:id/status', () => {
    it('updates pipeline status and notes', async () => {
      const req = new Request('http://localhost:3000/api/opportunities/opp-101/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'APPLIED', notes: 'Sent proposal via email' }),
      });

      const res = await handleUpdateStatus(req, 'opp-101', db);
      expect(res.status).toBe(200);

      const json = (await res.json()) as ApiResponse;
      expect(json.success).toBe(true);
      expect(json.status).toBe('APPLIED');
      expect(json.notes).toBe('Sent proposal via email');

      const updated = db.getOpportunityById('opp-101');
      expect(updated?.status).toBe('APPLIED');
      expect(updated?.notes).toBe('Sent proposal via email');
    });

    it('updates status without notes', async () => {
      const req = new Request('http://localhost:3000/api/opportunities/opp-102/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'INTERVIEWING' }),
      });

      const res = await handleUpdateStatus(req, 'opp-102', db);
      expect(res.status).toBe(200);

      const updated = db.getOpportunityById('opp-102');
      expect(updated?.status).toBe('INTERVIEWING');
    });

    it('rejects missing status field', async () => {
      const req = new Request('http://localhost:3000/api/opportunities/opp-101/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes: 'no status provided' }),
      });

      const res = await handleUpdateStatus(req, 'opp-101', db);
      expect(res.status).toBe(400);

      const json = (await res.json()) as ApiResponse;
      expect(json.error).toMatch(/Missing required status field/i);
    });

    it('rejects invalid evaluation status', async () => {
      const req = new Request('http://localhost:3000/api/opportunities/opp-101/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'INVALID_STATUS' }),
      });

      const res = await handleUpdateStatus(req, 'opp-101', db);
      expect(res.status).toBe(400);

      const json = (await res.json()) as ApiResponse;
      expect(json.error).toMatch(/Invalid status/i);
    });

    it('returns 404 for non-existent opportunity', async () => {
      const req = new Request('http://localhost:3000/api/opportunities/opp-9999/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'WON' }),
      });

      const res = await handleUpdateStatus(req, 'opp-9999', db);
      expect(res.status).toBe(404);

      const json = (await res.json()) as ApiResponse;
      expect(json.error).toMatch(/not found/i);
    });

    it('returns 400 for malformed json body', async () => {
      const req = new Request('http://localhost:3000/api/opportunities/opp-101/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'invalid-json{',
      });

      const res = await handleUpdateStatus(req, 'opp-101', db);
      expect(res.status).toBe(400);
      const json = (await res.json()) as ApiResponse;
      expect(json.error).toMatch(/Invalid JSON body/i);
    });

    it('handles unexpected non-Error object during status update', async () => {
      const brokenDb = {
        updateStatus: () => {
          throw 'Status update string error';
        },
      } as unknown as DatabaseService;

      const req = new Request('http://localhost:3000/api/opportunities/opp-101/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'CLOSED' }),
      });

      const res = await handleUpdateStatus(req, 'opp-101', brokenDb);
      expect(res.status).toBe(500);
      const json = (await res.json()) as ApiResponse;
      expect(json.error).toBe('Failed to update opportunity status');
    });
  });

  describe('GET /api/export/excel and /api/export/csv', () => {
    it('returns CSV stream with proper headers and content', async () => {
      const req = new Request('http://localhost:3000/api/export/csv');
      const res = await handleExportCsv(req, db);

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toContain('text/csv');
      expect(res.headers.get('Content-Disposition')).toContain('attachment; filename="gigpulse-opportunities-');
      const csv = await res.text();
      expect(csv).toContain('Senior TypeScript Architect');
      expect(csv).toContain('StartupLabs');
    });

    it('filters exported CSV by track and platform', async () => {
      const req = new Request('http://localhost:3000/api/export/excel?track=freelance&platform=remoteok&status=ALERTED&search=TypeScript');
      const res = await handleExportCsv(req, db);

      const csv = await res.text();
      expect(csv).toContain('Senior TypeScript Architect');
      expect(csv).not.toContain('StartupLabs');
    });

    it('handles non-Error in export handler', async () => {
      const brokenDb = {
        getOpportunities: () => {
          throw 'Non error in export';
        },
      } as unknown as DatabaseService;

      const req = new Request('http://localhost:3000/api/export/excel');
      const res = await handleExportCsv(req, brokenDb);

      expect(res.status).toBe(500);
      const json = (await res.json()) as ApiResponse;
      expect(json.error).toBe('Failed to export opportunities');
    });

    it('handles Error instance in export handler', async () => {
      const brokenDb = {
        getOpportunities: () => {
          throw new Error('Export custom error');
        },
      } as unknown as DatabaseService;

      const req = new Request('http://localhost:3000/api/export/csv');
      const res = await handleExportCsv(req, brokenDb);

      expect(res.status).toBe(500);
      const json = (await res.json()) as ApiResponse;
      expect(json.error).toBe('Export custom error');
    });
  });

  describe('GET & PUT /api/profile', () => {
    it('returns default empty profile if none saved yet', async () => {
      const req = new Request('http://localhost:3000/api/profile');
      const res = await handleGetProfile(req, db);

      expect(res.status).toBe(200);
      const json = (await res.json()) as ApiResponse;
      expect(json.success).toBe(true);
      expect(json.profile?.skills).toEqual([]);
      expect(json.profile?.resumeSummary).toBe('');
      expect(json.profile?.projects).toEqual([]);
    });

    it('updates and reads candidate UserProfile', async () => {
      const candidateProfile: UserProfile = {
        skills: ['TypeScript', 'Next.js', 'PostgreSQL', 'Tailwind CSS'],
        resumeSummary: 'Full-stack specialist with 7+ years creating performant web applications.',
        projects: [
          {
            title: 'GigPulse Engine',
            description: 'Autonomous job scraper and proposal generator',
            url: 'https://gigpulse.dev',
            github: 'https://github.com/developer/gigpulse',
            techStack: ['TypeScript', 'SQLite', 'Next.js'],
          },
        ],
        preferredTech: ['TypeScript', 'Next.js'],
        minBudget: 5000,
        targetCompensation: '$140k/yr',
      };

      const putReq = new Request('http://localhost:3000/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(candidateProfile),
      });

      const putRes = await handleUpdateProfile(putReq, db);
      expect(putRes.status).toBe(200);
      const putJson = (await putRes.json()) as ApiResponse;
      expect(putJson.success).toBe(true);
      expect(putJson.profile?.skills).toContain('TypeScript');

      // Now GET should return saved profile
      const getReq = new Request('http://localhost:3000/api/profile');
      const getRes = await handleGetProfile(getReq, db);
      expect(getRes.status).toBe(200);
      const getJson = (await getRes.json()) as ApiResponse;
      expect(getJson.profile?.skills).toEqual(candidateProfile.skills);
      expect(getJson.profile?.projects[0].github).toBe('https://github.com/developer/gigpulse');
    });

    it('rejects invalid profile payload', async () => {
      const req = new Request('http://localhost:3000/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ skills: 'not-an-array' }),
      });

      const res = await handleUpdateProfile(req, db);
      expect(res.status).toBe(400);
      const json = (await res.json()) as ApiResponse;
      expect(json.error).toMatch(/Invalid profile payload/i);
    });

    it('rejects malformed json in PUT profile', async () => {
      const req = new Request('http://localhost:3000/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: 'invalid-json',
      });

      const res = await handleUpdateProfile(req, db);
      expect(res.status).toBe(400);
    });

    it('rejects non-object profile body', async () => {
      const req = new Request('http://localhost:3000/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(12345),
      });

      const res = await handleUpdateProfile(req, db);
      expect(res.status).toBe(400);
      const json = (await res.json()) as ApiResponse;
      expect(json.error).toMatch(/expected object/i);
    });

    it('handles profile with default non-array projects or preferredTech', async () => {
      const req = new Request('http://localhost:3000/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          skills: ['Elixir'],
          resumeSummary: 'BEAM expert',
          projects: 'not-array',
          preferredTech: null,
        }),
      });

      const res = await handleUpdateProfile(req, db);
      expect(res.status).toBe(200);
      const json = (await res.json()) as ApiResponse;
      expect(json.profile?.projects).toEqual([]);
      expect(json.profile?.preferredTech).toEqual([]);
    });

    it('handles Error instance thrown during profile operations', async () => {
      const brokenDb = {
        getUserProfile: () => {
          throw new Error('Profile Error instance get');
        },
        saveUserProfile: () => {
          throw new Error('Profile Error instance save');
        },
      } as unknown as DatabaseService;

      const getReq = new Request('http://localhost:3000/api/profile');
      const getRes = await handleGetProfile(getReq, brokenDb);
      expect(getRes.status).toBe(500);
      const getJson = (await getRes.json()) as ApiResponse;
      expect(getJson.error).toBe('Profile Error instance get');

      const putReq = new Request('http://localhost:3000/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ skills: ['C++'] }),
      });
      const putRes = await handleUpdateProfile(putReq, brokenDb);
      expect(putRes.status).toBe(500);
      const putJson = (await putRes.json()) as ApiResponse;
      expect(putJson.error).toBe('Profile Error instance save');
    });

    it('handles non-Error thrown during profile operations', async () => {
      const brokenDb = {
        getUserProfile: () => {
          throw 'Profile string get error';
        },
        saveUserProfile: () => {
          throw 'Profile string save error';
        },
      } as unknown as DatabaseService;

      const getReq = new Request('http://localhost:3000/api/profile');
      const getRes = await handleGetProfile(getReq, brokenDb);
      expect(getRes.status).toBe(500);
      const getJson = (await getRes.json()) as ApiResponse;
      expect(getJson.error).toBe('Failed to retrieve profile');

      const putReq = new Request('http://localhost:3000/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ skills: ['C++'] }),
      });
      const putRes = await handleUpdateProfile(putReq, brokenDb);
      expect(putRes.status).toBe(500);
      const putJson = (await putRes.json()) as ApiResponse;
      expect(putJson.error).toBe('Failed to save profile');
    });
  });

  describe('Central API Router (handleApiRequest)', () => {
    it('dispatches GET /api/opportunities', async () => {
      const req = new Request('http://localhost:3000/api/opportunities?track=freelance');
      const res = await handleApiRequest(req, db);
      expect(res.status).toBe(200);
      const json = (await res.json()) as ApiResponse;
      expect(json.opportunities?.length).toBe(1);
    });

    it('dispatches POST /api/opportunities/:id/status', async () => {
      const req = new Request('http://localhost:3000/api/opportunities/opp-101/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'WON' }),
      });
      const res = await handleApiRequest(req, db);
      expect(res.status).toBe(200);
      const json = (await res.json()) as ApiResponse;
      expect(json.status).toBe('WON');
    });

    it('dispatches GET /api/export/excel and /api/export/csv', async () => {
      const req1 = new Request('http://localhost:3000/api/export/excel');
      const res1 = await handleApiRequest(req1, db);
      expect(res1.status).toBe(200);
      expect(res1.headers.get('Content-Type')).toContain('text/csv');

      const req2 = new Request('http://localhost:3000/api/export/csv');
      const res2 = await handleApiRequest(req2, db);
      expect(res2.status).toBe(200);
    });

    it('dispatches GET & PUT /api/profile', async () => {
      const getReq = new Request('http://localhost:3000/api/profile');
      const getRes = await handleApiRequest(getReq, db);
      expect(getRes.status).toBe(200);

      const putReq = new Request('http://localhost:3000/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          skills: ['Rust'],
          resumeSummary: 'Rustacean',
          projects: [],
          preferredTech: ['Rust'],
        }),
      });
      const putRes = await handleApiRequest(putReq, db);
      expect(putRes.status).toBe(200);
    });

    it('returns 404 for unknown route or method', async () => {
      const unknownPath = new Request('http://localhost:3000/api/unknown-endpoint');
      const res1 = await handleApiRequest(unknownPath, db);
      expect(res1.status).toBe(404);
      const json1 = (await res1.json()) as ApiResponse;
      expect(json1.error).toBe('Not Found');

      const unsupportedMethod1 = new Request('http://localhost:3000/api/opportunities', {
        method: 'DELETE',
      });
      const res2 = await handleApiRequest(unsupportedMethod1, db);
      expect(res2.status).toBe(404);

      const unsupportedMethod2 = new Request('http://localhost:3000/api/opportunities/opp-101/status', {
        method: 'GET',
      });
      const res3 = await handleApiRequest(unsupportedMethod2, db);
      expect(res3.status).toBe(404);

      const unsupportedMethod3 = new Request('http://localhost:3000/api/export/excel', {
        method: 'POST',
      });
      const res4 = await handleApiRequest(unsupportedMethod3, db);
      expect(res4.status).toBe(404);

      const unsupportedMethod4 = new Request('http://localhost:3000/api/profile', {
        method: 'DELETE',
      });
      const res5 = await handleApiRequest(unsupportedMethod4, db);
      expect(res5.status).toBe(404);
    });
  });
});
