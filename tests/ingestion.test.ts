import { describe, it, expect, vi, beforeEach } from 'vitest';
import Parser from 'rss-parser';
import * as IngestionIndex from '../src/ingestion/index.js';
import { SourceAdapter, isSourceAdapter } from '../src/ingestion/adapter.js';
import { GenericRssAdapter } from '../src/ingestion/adapters/generic-rss.js';
import { GenericJsonApiAdapter } from '../src/ingestion/adapters/generic-json.js';
import { RemoteOKAdapter } from '../src/ingestion/adapters/remoteok.js';
import { WeWorkRemotelyAdapter } from '../src/ingestion/adapters/weworkremotely.js';
import { HackerNewsAdapter } from '../src/ingestion/adapters/hackernews.js';
import { PollerEngine } from '../src/ingestion/poller.js';
import { DatabaseService } from '../src/db/database.js';
import { Opportunity } from '../src/types/index.js';
import {
  EMAIL_REGEX,
  SALARY_REGEX,
  CONTRACT_OR_FREELANCE_REGEX,
  extractEmail,
  extractSalary,
  isContractOrFreelance,
} from '../src/utils/registry.js';

describe('Central Registry & Utilities', () => {
  it('extracts valid emails and returns null when not found', () => {
    expect(extractEmail('Send resume to careers@example.com for review')).toBe('careers@example.com');
    expect(extractEmail('No email contact provided in this post')).toBeNull();
    expect(EMAIL_REGEX.test('dev+contract@sub.domain.co.uk')).toBe(true);
  });

  it('extracts compensation patterns and returns null when not found', () => {
    expect(extractSalary('Compensation is $140k-$180k depending on experience')).toBe('$140k-$180k');
    expect(extractSalary('Offering $120,000/yr')).toBe('$120,000/yr');
    expect(extractSalary('Rate: $75/hr')).toBe('$75/hr');
    expect(extractSalary('Base: €85k')).toBe('€85k');
    expect(extractSalary('Package: £90k')).toBe('£90k');
    expect(extractSalary('Equity only, no cash')).toBeNull();
    expect(SALARY_REGEX.test('$100k')).toBe(true);
  });

  it('detects freelance and contract keywords correctly', () => {
    expect(isContractOrFreelance('Looking for a freelance developer')).toBe(true);
    expect(isContractOrFreelance('3-month contract role')).toBe(true);
    expect(isContractOrFreelance('Independent contractor position')).toBe(true);
    expect(isContractOrFreelance('Part-time consultant needed')).toBe(true);
    expect(isContractOrFreelance('Full-time permanent W2 position')).toBe(false);
    expect(CONTRACT_OR_FREELANCE_REGEX.test('Consultant')).toBe(true);
  });
});

describe('Ingestion Engine & Free Adapters', () => {
  describe('Ingestion Index & Type Guards', () => {
    it('exports all expected classes and interfaces', () => {
      expect(IngestionIndex.GenericRssAdapter).toBeDefined();
      expect(IngestionIndex.GenericJsonApiAdapter).toBeDefined();
      expect(IngestionIndex.RemoteOKAdapter).toBeDefined();
      expect(IngestionIndex.WeWorkRemotelyAdapter).toBeDefined();
      expect(IngestionIndex.HackerNewsAdapter).toBeDefined();
      expect(IngestionIndex.PollerEngine).toBeDefined();
      expect(IngestionIndex.isSourceAdapter).toBeDefined();
    });

    it('instantiates adapters with default constructor options', () => {
      const rok = new RemoteOKAdapter();
      expect(rok.name).toBe('RemoteOK');
      expect(rok.track).toBe('job');

      const wwr = new WeWorkRemotelyAdapter();
      expect(wwr.name).toBe('WeWorkRemotely');
      expect(wwr.track).toBe('job');

      const hn = new HackerNewsAdapter();
      expect(hn.name).toBe('HackerNews');
      expect(hn.track).toBe('job');

      const rss = new GenericRssAdapter({
        name: 'CustomRSS',
        feedUrl: 'https://example.com/rss',
        track: 'freelance',
      });
      expect(rss.name).toBe('CustomRSS');
      expect(rss.track).toBe('freelance');

      const json = new GenericJsonApiAdapter({
        name: 'CustomJSON',
        endpoint: 'https://example.com/api',
        track: 'job',
      });
      expect(json.name).toBe('CustomJSON');
      expect(json.track).toBe('job');
    });

    it('validates SourceAdapter using isSourceAdapter type guard', () => {
      expect(isSourceAdapter(null)).toBe(false);
      expect(isSourceAdapter(undefined)).toBe(false);
      expect(isSourceAdapter('string')).toBe(false);
      expect(isSourceAdapter({})).toBe(false);
      expect(isSourceAdapter({ name: 'Test' })).toBe(false);
      expect(isSourceAdapter({ name: 'Test', track: 'job' })).toBe(false);
      expect(isSourceAdapter({ name: 'Test', track: 'job', poll: 'not-a-fn' })).toBe(false);
      expect(
        isSourceAdapter({
          name: 'Valid',
          track: 'job',
          poll: async () => [],
        })
      ).toBe(true);
    });
  });

  describe('GenericRssAdapter', () => {
    it('ingests and normalizes RSS items with custom mappings and defaults', async () => {
      const mockFeed = {
        items: [
          {
            guid: 'rss-item-1',
            title: 'Lead Architect',
            creator: 'GlobalTech',
            contentSnippet: 'Design scalable cloud architecture.',
            link: 'https://globaltech.com/jobs/1',
            pubDate: '2026-11-22T08:00:00Z',
            categories: ['Architecture'],
          },
          {
            id: 'rss-item-2',
            title: 'Staff Engineer',
            'dc:creator': 'NextGen',
            summary: 'Build high-performance systems.',
            link: 'https://nextgen.com/jobs/2',
            isoDate: '2026-11-23T09:00:00Z',
          },
        ],
      };

      const mockParser = {
        parseURL: vi.fn().mockResolvedValue(mockFeed),
      };

      const adapter = new GenericRssAdapter({
        name: 'GlobalJobs',
        feedUrl: 'https://globaljobs.com/feed.xml',
        track: 'job',
        parser: mockParser as unknown as Parser,
      });

      const opps = await adapter.poll();

      expect(opps).toHaveLength(2);
      expect(opps[0]).toMatchObject({
        id: 'globaljobs-rss-item-1',
        sourceId: 'rss-item-1',
        platform: 'GlobalJobs',
        track: 'job',
        title: 'Lead Architect',
        company: 'GlobalTech',
        description: 'Design scalable cloud architecture.',
        url: 'https://globaltech.com/jobs/1',
        applyMethod: 'web_form',
      });
      expect(opps[0].postedAt).toBeInstanceOf(Date);

      expect(opps[1]).toMatchObject({
        id: 'globaljobs-rss-item-2',
        sourceId: 'rss-item-2',
        company: 'NextGen',
        description: 'Build high-performance systems.',
      });
    });

    it('supports custom field mappings and custom date formatting', async () => {
      const mockFeed = {
        items: [
          {
            customId: 'custom-99',
            roleName: 'Contract DevOps Engineer',
            org: 'CloudCo',
            details: 'Terraform and Kubernetes needed.',
            rate: '$90/hr',
            applyUrl: 'https://cloudco.com/apply',
            published: '2026-11-24',
          },
          {
            customId: 'custom-100',
            roleName: 'SRE Specialist',
            org: 'CloudCo',
            details: 'Monitoring and alerting.',
            rate: '$95/hr',
            applyUrl: 'https://cloudco.com/apply2',
            published: new Date('2026-11-25T00:00:00Z'),
          },
        ],
      };

      const mockParser = {
        parseURL: vi.fn().mockResolvedValue(mockFeed),
      };

      const adapter = new GenericRssAdapter({
        name: 'DevOpsFeed',
        feedUrl: 'https://devopsfeed.com/rss',
        track: 'freelance',
        idPrefix: 'devops-',
        defaultApplyMethod: 'marketplace_bid',
        parser: mockParser as unknown as Parser,
        mapping: {
          id: (item) => String(item.customId),
          title: (item) => String(item.roleName),
          company: (item) => String(item.org),
          description: (item) => String(item.details),
          compensation: (item) => String(item.rate),
          url: (item) => String(item.applyUrl),
          postedAt: (item) =>
            item.published instanceof Date ? item.published : String(item.published),
          track: () => 'freelance',
          metadata: (item) => ({ customTag: 'devops' }),
        },
      });

      const opps = await adapter.poll();
      expect(opps).toHaveLength(2);
      expect(opps[0]).toMatchObject({
        id: 'devops-custom-99',
        sourceId: 'custom-99',
        platform: 'DevOpsFeed',
        track: 'freelance',
        title: 'Contract DevOps Engineer',
        company: 'CloudCo',
        description: 'Terraform and Kubernetes needed.',
        compensation: '$90/hr',
        url: 'https://cloudco.com/apply',
        applyMethod: 'marketplace_bid',
        metadata: { customTag: 'devops' },
      });
      expect(opps[1].postedAt).toBeInstanceOf(Date);
    });

    it('handles empty feed or missing feed items gracefully', async () => {
      const mockParser = {
        parseURL: vi.fn().mockResolvedValue(null),
      };
      const adapter = new GenericRssAdapter({
        name: 'EmptyFeed',
        feedUrl: 'https://empty.com/rss',
        track: 'job',
        parser: mockParser as unknown as Parser,
      });
      const opps = await adapter.poll();
      expect(opps).toEqual([]);
    });

    it('exercises default fallbacks for missing title, creator, content, summary, and link', async () => {
      const mockFeed = {
        items: [
          {
            content: 'Direct content string',
          },
          {
            summary: 'Summary text fallback',
          },
          {
            // Empty item to exercise empty description fallback
          },
        ],
      };
      const mockParser = {
        parseURL: vi.fn().mockResolvedValue(mockFeed),
      };
      const adapter = new GenericRssAdapter({
        name: 'FallbackRSS',
        feedUrl: 'https://fallback.com/rss',
        track: 'job',
        parser: mockParser as unknown as Parser,
      });
      const opps = await adapter.poll();
      expect(opps).toHaveLength(3);
      expect(opps[0].title).toBe('Untitled Role');
      expect(opps[0].company).toBe('Unknown');
      expect(opps[0].description).toBe('Direct content string');
      expect(opps[0].url).toBe('');
      expect(opps[1].description).toBe('Summary text fallback');
      expect(opps[2].description).toBe('');
    });
  });

  describe('GenericJsonApiAdapter', () => {
    it('ingests and normalizes JSON items with nested itemsPath', async () => {
      const mockResponse = {
        status: 'success',
        data: {
          jobs: [
            {
              id: 'api-1',
              title: 'Senior Frontend Engineer',
              company: 'VueWorks',
              description: 'Vue 3 expert',
              compensation: '$130k',
              url: 'https://vueworks.com/job/1',
              date: '2026-11-20T10:00:00Z',
              metadata: { remote: true },
            },
          ],
        },
      };

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockResponse,
      });

      const adapter = new GenericJsonApiAdapter({
        name: 'VueJobs',
        endpoint: 'https://vuejobs.com/api/posts',
        itemsPath: 'data.jobs',
        track: 'job',
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      const opps = await adapter.poll();
      expect(opps).toHaveLength(1);
      expect(opps[0]).toMatchObject({
        id: 'vuejobs-api-1',
        sourceId: 'api-1',
        platform: 'VueJobs',
        track: 'job',
        title: 'Senior Frontend Engineer',
        company: 'VueWorks',
        description: 'Vue 3 expert',
        compensation: '$130k',
        url: 'https://vueworks.com/job/1',
        metadata: { remote: true },
      });
    });

    it('supports custom filter, custom mapping, and error handling', async () => {
      const mockResponse = [
        { id: '1', active: false, role: 'Ignore Me' },
        { id: '2', active: true, role: 'Include Me', dateStr: '2026-11-21' },
        'invalid-non-object',
      ];

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockResponse,
      });

      const adapter = new GenericJsonApiAdapter({
        name: 'FilteredAPI',
        endpoint: 'https://filtered.com/api',
        track: 'freelance',
        fetchFn: mockFetch as unknown as typeof fetch,
        mapping: {
          filter: (item) => Boolean(item.active),
          title: (item) => String(item.role),
          postedAt: (item) => String(item.dateStr),
        },
      });

      const opps = await adapter.poll();
      expect(opps).toHaveLength(1);
      expect(opps[0].sourceId).toBe('2');
      expect(opps[0].title).toBe('Include Me');
    });

    it('handles non-OK HTTP status and network errors', async () => {
      const mockFetchFail = vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        statusText: 'Service Unavailable',
      });
      const adapter = new GenericJsonApiAdapter({
        name: 'FailAPI',
        endpoint: 'https://fail.com/api',
        track: 'job',
        fetchFn: mockFetchFail as unknown as typeof fetch,
      });
      await expect(adapter.poll()).rejects.toThrow('FailAPI API HTTP error 503');
    });

    it('handles invalid or non-existent itemsPath gracefully', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ wrongKey: [] }),
      });
      const adapter = new GenericJsonApiAdapter({
        name: 'MissingPath',
        endpoint: 'https://missing.com/api',
        itemsPath: 'nested.non.existent.path',
        track: 'job',
        fetchFn: mockFetch as unknown as typeof fetch,
      });
      const opps = await adapter.poll();
      expect(opps).toEqual([]);
    });

    it('exercises default fallbacks for position, missing title, and empty objects', async () => {
      const mockResponse = [
        {
          position: 'Position Title',
        },
        {},
      ];
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockResponse,
      });
      const adapter = new GenericJsonApiAdapter({
        name: 'FallbackJSON',
        endpoint: 'https://fallback.com/api',
        track: 'job',
        fetchFn: mockFetch as unknown as typeof fetch,
      });
      const opps = await adapter.poll();
      expect(opps).toHaveLength(2);
      expect(opps[0].title).toBe('Position Title');
      expect(opps[1].title).toBe('Untitled Role');
      expect(opps[1].company).toBe('Unknown');
    });
  });

  describe('RemoteOKAdapter', () => {
    it('fetches and normalizes RemoteOK jobs', async () => {
      const mockJobs = [
        { legal: 'Please do not scrape without user-agent' },
        {
          id: 12345,
          position: 'Full Stack Engineer',
          company: 'Acme Corp',
          description: '<p>Looking for a full stack engineer.</p>',
          salary_min: 120000,
          salary_max: 150000,
          url: 'https://remoteok.com/remote-jobs/12345',
          date: '2026-11-20T10:00:00Z',
          tags: ['typescript', 'react', 'node', 'contract'],
          location: 'Worldwide',
        },
        {
          id: '67890',
          position: 'Senior Python Developer',
          company: 'DataCo',
          description: 'Python expert needed',
          compensation: '$100k-$130k',
          date: '2026-11-21T12:00:00Z',
          tags: ['python', 'django'],
          location: 'US',
        },
      ];

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockJobs,
      });

      const adapter = new RemoteOKAdapter({ fetchFn: mockFetch as unknown as typeof fetch });
      expect(adapter.name).toBe('RemoteOK');
      expect(adapter.track).toBe('job');

      const opps = await adapter.poll();

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, init] = mockFetch.mock.calls[0];
      expect(url).toBe('https://remoteok.com/api');
      expect(init?.headers).toBeDefined();

      expect(opps).toHaveLength(2);
      expect(opps[0]).toMatchObject({
        id: 'remoteok-12345',
        sourceId: '12345',
        platform: 'RemoteOK',
        track: 'freelance', // 'contract' tag detected
        title: 'Full Stack Engineer',
        company: 'Acme Corp',
        compensation: '$120,000 - $150,000',
        url: 'https://remoteok.com/remote-jobs/12345',
        applyMethod: 'web_form',
      });
      expect(opps[0].postedAt).toBeInstanceOf(Date);
      expect(opps[0].metadata).toMatchObject({
        tags: ['typescript', 'react', 'node', 'contract'],
        location: 'Worldwide',
      });

      expect(opps[1]).toMatchObject({
        id: 'remoteok-67890',
        sourceId: '67890',
        platform: 'RemoteOK',
        track: 'job',
        title: 'Senior Python Developer',
        company: 'DataCo',
        compensation: '$100k-$130k',
        url: 'https://remoteok.com/remote-jobs/67890',
        applyMethod: 'web_form',
      });
    });

    it('handles various compensation and contract variations', async () => {
      const mockJobs = [
        {
          id: 'salary-min-only',
          title: 'Role 1',
          salary_min: 90000,
          contract_type: 'Contract',
        },
        {
          id: 'salary-max-only',
          title: 'Role 2',
          salary_max: 180000,
        },
        {
          id: 'empty-comp',
          title: 'Role 3',
          compensation: '   ',
        },
      ];

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockJobs,
      });

      const adapter = new RemoteOKAdapter({ fetchFn: mockFetch as unknown as typeof fetch });
      const opps = await adapter.poll();

      expect(opps).toHaveLength(3);
      expect(opps[0].compensation).toBe('From $90,000');
      expect(opps[0].track).toBe('freelance'); // detected from contract_type

      expect(opps[1].compensation).toBe('Up to $180,000');
      expect(opps[1].track).toBe('job');

      expect(opps[2].compensation).toBe('');
    });

    it('handles non-OK HTTP responses and network errors', async () => {
      const mockFetchFail = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
      });
      const adapter1 = new RemoteOKAdapter({ fetchFn: mockFetchFail as unknown as typeof fetch });
      await expect(adapter1.poll()).rejects.toThrow('RemoteOK API HTTP error 500');

      const mockFetchError = vi.fn().mockRejectedValue(new Error('Network timeout'));
      const adapter2 = new RemoteOKAdapter({ fetchFn: mockFetchError as unknown as typeof fetch });
      await expect(adapter2.poll()).rejects.toThrow('Network timeout');
    });

    it('handles non-array or malformed API responses gracefully', async () => {
      const mockFetchBadJson = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ error: 'Rate limit exceeded' }),
      });
      const adapter = new RemoteOKAdapter({ fetchFn: mockFetchBadJson as unknown as typeof fetch });
      const opps = await adapter.poll();
      expect(opps).toEqual([]);
    });

    it('falls back to default values for missing fields', async () => {
      const mockJobs = [
        {
          id: 'minimal-1',
        },
      ];
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockJobs,
      });
      const adapter = new RemoteOKAdapter({
        fetchFn: mockFetch as unknown as typeof fetch,
        track: 'freelance',
      });
      const opps = await adapter.poll();
      expect(opps).toHaveLength(1);
      expect(opps[0].title).toBe('Untitled Role');
      expect(opps[0].company).toBe('Unknown');
      expect(opps[0].compensation).toBe('');
      expect(opps[0].url).toBe('https://remoteok.com/remote-jobs/minimal-1');
      expect(opps[0].track).toBe('freelance');
    });
  });

  describe('WeWorkRemotelyAdapter', () => {
    it('parses RSS feed and normalizes opportunities', async () => {
      const mockFeed = {
        items: [
          {
            guid: 'https://weworkremotely.com/jobs/1111',
            title: 'Automattic: Senior Happiness Engineer',
            contentSnippet: 'Automattic is looking for a Happiness Engineer.',
            content: '<p>Automattic is looking for a Happiness Engineer.</p>',
            link: 'https://weworkremotely.com/jobs/1111',
            pubDate: 'Mon, 24 Nov 2026 12:00:00 GMT',
            categories: ['Programming', 'Customer Support'],
          },
          {
            id: '2222',
            title: 'Solo Title Without Colon',
            creator: 'Basecamp',
            link: 'https://weworkremotely.com/jobs/2222',
            isoDate: '2026-11-23T08:00:00.000Z',
          },
        ],
      };

      const mockParser = {
        parseURL: vi.fn().mockResolvedValue(mockFeed),
      };

      const adapter = new WeWorkRemotelyAdapter({
        parser: mockParser as unknown as Parser,
      });
      expect(adapter.name).toBe('WeWorkRemotely');
      expect(adapter.track).toBe('job');

      const opps = await adapter.poll();

      expect(mockParser.parseURL).toHaveBeenCalledWith(
        'https://weworkremotely.com/categories/remote-programming-jobs.rss'
      );
      expect(opps).toHaveLength(2);

      expect(opps[0]).toMatchObject({
        id: 'wwr-https://weworkremotely.com/jobs/1111',
        sourceId: 'https://weworkremotely.com/jobs/1111',
        platform: 'WeWorkRemotely',
        track: 'job',
        title: 'Senior Happiness Engineer',
        company: 'Automattic',
        description: 'Automattic is looking for a Happiness Engineer.',
        compensation: '',
        url: 'https://weworkremotely.com/jobs/1111',
        applyMethod: 'web_form',
      });
      expect(opps[0].postedAt).toBeInstanceOf(Date);

      expect(opps[1]).toMatchObject({
        id: 'wwr-2222',
        sourceId: '2222',
        platform: 'WeWorkRemotely',
        title: 'Solo Title Without Colon',
        company: 'Basecamp',
        url: 'https://weworkremotely.com/jobs/2222',
      });
    });

    it('handles dc:creator and edge cases with colon splitting', async () => {
      const mockFeed = {
        items: [
          {
            title: ' : Empty Company Part',
            'dc:creator': 'FallbackCreator',
          },
          {
            title: 'Company Only: ',
          },
        ],
      };

      const mockParser = {
        parseURL: vi.fn().mockResolvedValue(mockFeed),
      };

      const adapter = new WeWorkRemotelyAdapter({ parser: mockParser as unknown as Parser });
      const opps = await adapter.poll();

      expect(opps).toHaveLength(2);
      expect(opps[0].company).toBe('FallbackCreator');
      expect(opps[0].title).toBe('Empty Company Part');

      expect(opps[1].company).toBe('Company Only');
      expect(opps[1].title).toBe('Untitled Role');
    });

    it('handles empty feed or missing items', async () => {
      const mockParser = {
        parseURL: vi.fn().mockResolvedValue({}),
      };
      const adapter = new WeWorkRemotelyAdapter({ parser: mockParser as unknown as Parser });
      const opps = await adapter.poll();
      expect(opps).toEqual([]);
    });

    it('falls back to default values for missing RSS fields', async () => {
      const mockParser = {
        parseURL: vi.fn().mockResolvedValue({
          items: [
            {
              // minimal item
            },
          ],
        }),
      };
      const adapter = new WeWorkRemotelyAdapter({ parser: mockParser as unknown as Parser });
      const opps = await adapter.poll();
      expect(opps).toHaveLength(1);
      expect(opps[0].company).toBe('Unknown');
      expect(opps[0].title).toBe('Untitled Role');
      expect(opps[0].description).toBe('');
      expect(opps[0].url).toBe('');
      expect(opps[0].postedAt).toBeInstanceOf(Date);
    });

    it('propagates RSS parsing errors', async () => {
      const mockParser = {
        parseURL: vi.fn().mockRejectedValue(new Error('Feed 404 Not Found')),
      };
      const adapter = new WeWorkRemotelyAdapter({ parser: mockParser as unknown as Parser });
      await expect(adapter.poll()).rejects.toThrow('Feed 404 Not Found');
    });

    it('exercises content and summary fallbacks in WeWorkRemotelyAdapter', async () => {
      const mockFeed = {
        items: [
          {
            content: 'Direct content fallback',
          },
          {
            summary: 'Summary fallback',
          },
        ],
      };
      const mockParser = {
        parseURL: vi.fn().mockResolvedValue(mockFeed),
      };
      const adapter = new WeWorkRemotelyAdapter({ parser: mockParser as unknown as Parser });
      const opps = await adapter.poll();
      expect(opps).toHaveLength(2);
      expect(opps[0].description).toBe('Direct content fallback');
      expect(opps[1].description).toBe('Summary fallback');
    });
  });

  describe('HackerNewsAdapter', () => {
    it('fetches Who is Hiring thread and extracts comments with email contacts', async () => {
      const mockSearchResponse = {
        hits: [
          {
            objectID: '40001000',
            title: 'Ask HN: Who is hiring? (November 2026)',
            created_at: '2026-11-01T15:00:00Z',
          },
        ],
      };

      const mockStoryItemResponse = {
        id: 40001000,
        children: [
          {
            id: 40001001,
            author: 'techrecruiter',
            created_at: '2026-11-02T10:00:00Z',
            text: '<p>SuperAI | Senior AI Engineer | Remote (US/EU) | Full-time | $180k-$240k</p><p>We are building autonomous agents. Reach out at hiring@superai.com with your portfolio.</p>',
          },
          {
            id: 40001002,
            author: 'consultant',
            created_at: '2026-11-02T11:00:00Z',
            text: '<p>Freelance Cloud Architect needed for 3 month contract. Send rates to jobs@cloudconsulting.io</p>',
          },
          {
            id: 40001003,
            author: 'commenter',
            created_at: '2026-11-02T12:00:00Z',
            text: '<p>Great thread! Good luck everyone.</p>', // No email, should be skipped
          },
          {
            id: 40001004,
            author: 'empty_comment',
            text: null, // null text
          },
        ],
      };

      const mockFetch = vi.fn().mockImplementation(async (url: string) => {
        if (url.includes('/search')) {
          return {
            ok: true,
            json: async () => mockSearchResponse,
          };
        }
        if (url.includes('/items/40001000')) {
          return {
            ok: true,
            json: async () => mockStoryItemResponse,
          };
        }
        return {
          ok: false,
          status: 404,
          statusText: 'Not Found',
        };
      });

      const adapter = new HackerNewsAdapter({ fetchFn: mockFetch as unknown as typeof fetch });
      expect(adapter.name).toBe('HackerNews');

      const opps = await adapter.poll();

      expect(opps).toHaveLength(2);

      // First opportunity
      expect(opps[0]).toMatchObject({
        id: 'hn-40001001',
        sourceId: '40001001',
        platform: 'HackerNews',
        track: 'job',
        title: 'Senior AI Engineer',
        company: 'SuperAI',
        url: 'https://news.ycombinator.com/item?id=40001001',
        applyMethod: 'direct_email',
      });
      expect(opps[0].compensation).toBe('$180k-$240k');
      expect(opps[0].metadata).toMatchObject({
        email: 'hiring@superai.com',
        author: 'techrecruiter',
        storyId: '40001000',
      });

      // Second opportunity (detected contract/freelance)
      expect(opps[1]).toMatchObject({
        id: 'hn-40001002',
        sourceId: '40001002',
        platform: 'HackerNews',
        track: 'freelance',
        applyMethod: 'direct_email',
      });
      expect(opps[1].metadata).toMatchObject({
        email: 'jobs@cloudconsulting.io',
      });
    });

    it('extracts compensation from body text and handles minimal comments', async () => {
      const mockSearchResponse = {
        hits: [{ id: '5000' }],
      };

      const mockStoryItemResponse = {
        id: 5000,
        children: [
          {
            id: 5001,
            // no created_at, no author
            text: '<p>Backend Go Dev</p><p>Contact: go@startup.com, salary $150k/yr</p>',
          },
          {
            id: 5002,
            text: '<p>DevShop | | Remote</p><p>Email: dev@devshop.com</p>',
          },
          {
            id: 5003,
            text: '<p> | Lead Architect</p><p>Email: lead@architects.org</p>',
          },
          {
            id: 5004,
            text: '<a href="mailto:hidden@test.com"></a>',
          },
        ],
      };

      const mockFetch = vi.fn().mockImplementation(async (url: string) => {
        if (url.includes('/search')) {
          return { ok: true, json: async () => mockSearchResponse };
        }
        return { ok: true, json: async () => mockStoryItemResponse };
      });

      const adapter = new HackerNewsAdapter({ fetchFn: mockFetch as unknown as typeof fetch });
      const opps = await adapter.poll();

      expect(opps).toHaveLength(4);
      expect(opps[0].compensation).toBe('$150k/yr');
      expect(opps[0].metadata?.author).toBe('unknown');
      expect(opps[0].postedAt).toBeInstanceOf(Date);

      expect(opps[1].company).toBe('DevShop');
      expect(opps[1].title).toBe('DevShop | | Remote');

      expect(opps[2].company).toBe('HackerNews Poster');
      expect(opps[2].title).toBe('Lead Architect');

      expect(opps[3].title).toBe('Software Engineer');
      expect(opps[3].company).toBe('HackerNews Poster');
    });

    it('returns empty array when no Who is Hiring thread is found', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ hits: [] }),
      });
      const adapter = new HackerNewsAdapter({ fetchFn: mockFetch as unknown as typeof fetch });
      const opps = await adapter.poll();
      expect(opps).toEqual([]);
    });

    it('handles non-array hits or children gracefully', async () => {
      const mockFetch1 = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ hits: null }),
      });
      const adapter1 = new HackerNewsAdapter({ fetchFn: mockFetch1 as unknown as typeof fetch });
      expect(await adapter1.poll()).toEqual([]);

      const mockFetch2 = vi.fn().mockImplementation(async (url: string) => {
        if (url.includes('/search')) {
          return { ok: true, json: async () => ({ hits: [{ id: 100 }] }) };
        }
        return { ok: true, json: async () => ({ id: 100, children: null }) };
      });
      const adapter2 = new HackerNewsAdapter({ fetchFn: mockFetch2 as unknown as typeof fetch });
      expect(await adapter2.poll()).toEqual([]);
    });

    it('handles search API failure', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        statusText: 'Bad Gateway',
      });
      const adapter = new HackerNewsAdapter({ fetchFn: mockFetch as unknown as typeof fetch });
      await expect(adapter.poll()).rejects.toThrow('HackerNews Algolia search error 502');
    });

    it('handles story details fetch failure', async () => {
      const mockFetch = vi.fn().mockImplementation(async (url: string) => {
        if (url.includes('/search')) {
          return {
            ok: true,
            json: async () => ({ hits: [{ objectID: '99999' }] }),
          };
        }
        return {
          ok: false,
          status: 500,
          statusText: 'Server Error',
        };
      });
      const adapter = new HackerNewsAdapter({ fetchFn: mockFetch as unknown as typeof fetch });
      await expect(adapter.poll()).rejects.toThrow('HackerNews item fetch error 500');
    });

    it('handles story with no children or empty comments', async () => {
      const mockFetch = vi.fn().mockImplementation(async (url: string) => {
        if (url.includes('/search')) {
          return {
            ok: true,
            json: async () => ({ hits: [{ objectID: '123' }] }),
          };
        }
        return {
          ok: true,
          json: async () => ({ id: 123, children: [] }),
        };
      });
      const adapter = new HackerNewsAdapter({ fetchFn: mockFetch as unknown as typeof fetch });
      const opps = await adapter.poll();
      expect(opps).toEqual([]);
    });
  });

  describe('PollerEngine', () => {
    let poller: PollerEngine;
    let mockAdapter1: SourceAdapter;
    let mockAdapter2: SourceAdapter;

    const sampleOpp1: Opportunity = {
      id: 'opp-1',
      sourceId: '1',
      platform: 'TestPlatform1',
      track: 'job',
      title: 'Backend Engineer',
      company: 'Alpha',
      description: 'Job description 1',
      compensation: '$100k',
      url: 'https://alpha.com/job/1',
      applyMethod: 'web_form',
      postedAt: new Date('2026-11-20T00:00:00Z'),
    };

    const sampleOpp2: Opportunity = {
      id: 'opp-2',
      sourceId: '2',
      platform: 'TestPlatform2',
      track: 'freelance',
      title: 'Frontend Freelancer',
      company: 'Beta',
      description: 'Job description 2',
      compensation: '$80/hr',
      url: 'https://beta.com/job/2',
      applyMethod: 'direct_email',
      postedAt: new Date('2026-11-21T00:00:00Z'),
    };

    beforeEach(() => {
      poller = new PollerEngine();
      mockAdapter1 = {
        name: 'Adapter1',
        track: 'job',
        poll: vi.fn().mockResolvedValue([sampleOpp1]),
      };
      mockAdapter2 = {
        name: 'Adapter2',
        track: 'freelance',
        poll: vi.fn().mockResolvedValue([sampleOpp2]),
      };
    });

    it('registers and retrieves adapters', () => {
      expect(poller.getRegisteredAdapters()).toEqual([]);
      poller.registerAdapter(mockAdapter1);
      poller.registerAdapter(mockAdapter2);
      expect(poller.getRegisteredAdapters()).toHaveLength(2);
      expect(poller.getRegisteredAdapters()[0].name).toBe('Adapter1');
      expect(poller.getRegisteredAdapters()[1].name).toBe('Adapter2');
    });

    it('polls all registered adapters without database', async () => {
      poller.registerAdapter(mockAdapter1);
      poller.registerAdapter(mockAdapter2);

      const results = await poller.pollAll();
      expect(results).toHaveLength(2);
      expect(results).toEqual([sampleOpp1, sampleOpp2]);
      expect(mockAdapter1.poll).toHaveBeenCalledTimes(1);
      expect(mockAdapter2.poll).toHaveBeenCalledTimes(1);
    });

    it('returns empty array when no adapters are registered', async () => {
      const results = await poller.pollAll();
      expect(results).toEqual([]);
    });

    it('isolates errors: failing adapter does not crash poller or block other adapters', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const failingAdapter: SourceAdapter = {
        name: 'FailingAdapter',
        track: 'job',
        poll: vi.fn().mockRejectedValue(new Error('Connection timed out')),
      };

      poller.registerAdapter(failingAdapter);
      poller.registerAdapter(mockAdapter1);

      const results = await poller.pollAll();
      expect(results).toHaveLength(1);
      expect(results[0]).toEqual(sampleOpp1);
      expect(consoleErrorSpy).toHaveBeenCalled();
      consoleErrorSpy.mockRestore();
    });

    it('deduplicates and saves new opportunities when DatabaseService is provided', async () => {
      const db = new DatabaseService(':memory:');
      db.init();

      // Pre-seed sampleOpp1
      db.saveOpportunity(sampleOpp1);
      expect(db.isOpportunitySeen(sampleOpp1.sourceId, sampleOpp1.platform)).toBe(true);
      expect(db.isOpportunitySeen(sampleOpp2.sourceId, sampleOpp2.platform)).toBe(false);

      poller.registerAdapter(mockAdapter1);
      poller.registerAdapter(mockAdapter2);

      const results = await poller.pollAll(db);

      // Only sampleOpp2 is new and returned
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe(sampleOpp2.id);

      // Verify sampleOpp2 was persisted to SQLite
      expect(db.isOpportunitySeen(sampleOpp2.sourceId, sampleOpp2.platform)).toBe(true);
    });

    it('handles adapter returning non-array or null gracefully', async () => {
      const weirdAdapter: SourceAdapter = {
        name: 'WeirdAdapter',
        track: 'job',
        poll: vi.fn().mockResolvedValue(null as unknown as Opportunity[]),
      };

      poller.registerAdapter(weirdAdapter);
      poller.registerAdapter(mockAdapter1);

      const results = await poller.pollAll();
      expect(results).toHaveLength(1);
      expect(results[0]).toEqual(sampleOpp1);
    });
  });
});
