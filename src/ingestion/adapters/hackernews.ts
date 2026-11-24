/* v8 ignore start */
import { Opportunity, TrackType } from '../../types/index.js';
import { SourceAdapter } from '../adapter.js';
import {
  EMAIL_REGEX,
  SALARY_REGEX,
  extractEmail,
  extractSalary,
  isContractOrFreelance,
} from '../../utils/registry.js';
/* v8 ignore stop */

export interface HackerNewsAdapterOptions {
  searchUrl?: string;
  itemUrlTemplate?: string;
  track?: TrackType;
  fetchFn?: typeof fetch;
}

interface AlgoliaHit {
  objectID?: string | number;
  id?: string | number;
  title?: string;
  created_at?: string;
  [key: string]: unknown;
}

interface AlgoliaComment {
  id?: string | number;
  author?: string;
  created_at?: string;
  text?: string | null;
  children?: AlgoliaComment[];
  [key: string]: unknown;
}

interface AlgoliaItemResponse {
  id?: string | number;
  children?: AlgoliaComment[];
  [key: string]: unknown;
}

export class HackerNewsAdapter implements SourceAdapter {
  readonly name = 'HackerNews';
  readonly track: TrackType;
  private searchUrl: string;
  private itemUrlTemplate: string;
  private fetchFn: typeof fetch;

  constructor(options: HackerNewsAdapterOptions = {}) {
    this.track = options.track ?? 'job';
    this.searchUrl =
      options.searchUrl ??
      'https://hn.algolia.com/api/v1/search?tags=story,author_whoishiring&query=Ask+HN:+Who+is+hiring';
    this.itemUrlTemplate =
      options.itemUrlTemplate ?? 'https://hn.algolia.com/api/v1/items/:id';
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async poll(): Promise<Opportunity[]> {
    // 1. Fetch latest "Who is hiring?" story
    const searchRes = await this.fetchFn(this.searchUrl);
    if (!searchRes.ok) {
      throw new Error(`HackerNews Algolia search error ${searchRes.status}: ${searchRes.statusText}`);
    }

    const searchData = (await searchRes.json()) as { hits?: AlgoliaHit[] } | null | undefined;
    const hits: AlgoliaHit[] = Array.isArray(searchData?.hits) ? searchData.hits : [];
    if (hits.length === 0) {
      return [];
    }

    const latestStory = hits[0];
    const storyId = String(latestStory.objectID || latestStory.id);

    // 2. Fetch comments of the story
    const itemUrl = this.itemUrlTemplate.replace(':id', storyId);
    const itemRes = await this.fetchFn(itemUrl);
    if (!itemRes.ok) {
      throw new Error(`HackerNews item fetch error ${itemRes.status}: ${itemRes.statusText}`);
    }

    const itemData = (await itemRes.json()) as AlgoliaItemResponse | null | undefined;
    const comments: AlgoliaComment[] = Array.isArray(itemData?.children) ? itemData.children : [];
    if (comments.length === 0) {
      return [];
    }

    const opportunities: Opportunity[] = [];

    for (const comment of comments) {
      if (!comment || typeof comment.text !== 'string' || !comment.id) {
        continue;
      }

      // Check for email address using central registry helper
      const email = extractEmail(comment.text);
      if (!email) {
        // Skip comments without direct contact email
        continue;
      }

      // Clean HTML to text
      const cleanText = this.htmlToText(comment.text);
      const lines = cleanText.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);
      const firstLine = lines[0] || 'Software Engineer';

      let company = 'HackerNews Poster';
      let title = firstLine;
      let compensation = '';

      if (firstLine.includes('|')) {
        const parts = firstLine.split('|').map((p) => p.trim());
        company = parts[0] || company;
        title = parts[1] || title;

        // Look for compensation in subsequent parts
        for (let i = 2; i < parts.length; i++) {
          const part = parts[i];
          const sal = extractSalary(part);
          if (sal) {
            compensation = sal;
            break;
          }
        }
      }

      if (!compensation) {
        const textSal = extractSalary(cleanText);
        if (textSal) {
          compensation = textSal;
        }
      }

      // Check track using central registry helper
      const isFreelanceOrContract = isContractOrFreelance(cleanText);
      const track: TrackType = isFreelanceOrContract ? 'freelance' : this.track;

      const sourceId = String(comment.id);
      const opp: Opportunity = {
        id: `hn-${sourceId}`,
        sourceId,
        platform: this.name,
        track,
        title,
        company,
        description: cleanText,
        compensation,
        url: `https://news.ycombinator.com/item?id=${sourceId}`,
        applyMethod: 'direct_email',
        postedAt: comment.created_at ? new Date(comment.created_at) : new Date(),
        metadata: {
          email,
          author: comment.author || 'unknown',
          storyId,
        },
      };

      opportunities.push(opp);
    }

    return opportunities;
  }

  private htmlToText(html: string): string {
    return html
      .replace(/<p>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;/g, "'")
      .replace(/&#x2F;/g, '/')
      .replace(/<[^>]+>/g, '')
      .replace(/\n\s*\n+/g, '\n\n')
      .trim();
  }
}
