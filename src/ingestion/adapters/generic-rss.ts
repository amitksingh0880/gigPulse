/* v8 ignore start */
import Parser from 'rss-parser';
import { Opportunity, TrackType, ApplyMethod } from '../../types/index.js';
import { SourceAdapter } from '../adapter.js';
/* v8 ignore stop */

export interface RssFieldMapping {
  id?: (item: Record<string, unknown>) => string;
  title?: (item: Record<string, unknown>) => string;
  company?: (item: Record<string, unknown>) => string;
  description?: (item: Record<string, unknown>) => string;
  compensation?: (item: Record<string, unknown>) => string;
  url?: (item: Record<string, unknown>) => string;
  postedAt?: (item: Record<string, unknown>) => Date | string;
  track?: (item: Record<string, unknown>) => TrackType;
  metadata?: (item: Record<string, unknown>) => Record<string, unknown>;
}

export interface GenericRssAdapterConfig {
  name: string;
  feedUrl: string;
  track: TrackType;
  idPrefix?: string;
  defaultApplyMethod?: ApplyMethod;
  mapping?: RssFieldMapping;
  parser?: Parser;
}

export class GenericRssAdapter implements SourceAdapter {
  readonly name: string;
  readonly track: TrackType;
  protected feedUrl: string;
  protected idPrefix: string;
  protected defaultApplyMethod: ApplyMethod;
  protected mapping?: RssFieldMapping;
  protected parser: Parser;

  constructor(config: GenericRssAdapterConfig) {
    this.name = config.name;
    this.feedUrl = config.feedUrl;
    this.track = config.track;
    this.idPrefix = config.idPrefix ?? `${config.name.toLowerCase()}-`;
    this.defaultApplyMethod = config.defaultApplyMethod ?? 'web_form';
    this.mapping = config.mapping;
    this.parser = config.parser ?? new Parser();
  }

  async poll(): Promise<Opportunity[]> {
    const feed = await this.parser.parseURL(this.feedUrl);
    if (!feed || !Array.isArray(feed.items)) {
      return [];
    }

    const opportunities: Opportunity[] = [];

    for (const rawItem of feed.items) {
      const item = rawItem as Record<string, unknown>;
      const sourceId = this.mapping?.id
        ? this.mapping.id(item)
        : String(item.guid || item.id || item.link || Math.random().toString(36).substring(2));

      const title = this.mapping?.title
        ? this.mapping.title(item)
        : typeof item.title === 'string'
          ? item.title
          : 'Untitled Role';

      const company = this.mapping?.company
        ? this.mapping.company(item)
        : typeof item.creator === 'string'
          ? item.creator
          : typeof item['dc:creator'] === 'string'
            ? (item['dc:creator'] as string)
            : 'Unknown';

      const description = this.mapping?.description
        ? this.mapping.description(item)
        : typeof item.contentSnippet === 'string'
          ? item.contentSnippet
          : typeof item.content === 'string'
            ? (item.content as string)
            : typeof item.summary === 'string'
              ? (item.summary as string)
              : '';

      const compensation = this.mapping?.compensation
        ? this.mapping.compensation(item)
        : '';

      const url = this.mapping?.url
        ? this.mapping.url(item)
        : typeof item.link === 'string'
          ? item.link
          : '';

      let postedAt = new Date();
      if (this.mapping?.postedAt) {
        const customDate = this.mapping.postedAt(item);
        postedAt = customDate instanceof Date ? customDate : new Date(customDate);
      } else if (typeof item.pubDate === 'string') {
        postedAt = new Date(item.pubDate);
      } else if (typeof item.isoDate === 'string') {
        postedAt = new Date(item.isoDate);
      }

      const track = this.mapping?.track
        ? this.mapping.track(item)
        : this.track;

      const metadata = this.mapping?.metadata
        ? this.mapping.metadata(item)
        : {
            categories: Array.isArray(item.categories) ? item.categories : [],
            guid: item.guid,
          };

      const opp: Opportunity = {
        id: `${this.idPrefix}${sourceId}`,
        sourceId,
        platform: this.name,
        track,
        title,
        company,
        description,
        compensation,
        url,
        applyMethod: this.defaultApplyMethod,
        postedAt,
        metadata,
      };

      opportunities.push(opp);
    }

    return opportunities;
  }
}
