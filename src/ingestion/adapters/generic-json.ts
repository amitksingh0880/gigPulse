/* v8 ignore start */
import { Opportunity, TrackType, ApplyMethod } from '../../types/index.js';
import { SourceAdapter } from '../adapter.js';
/* v8 ignore stop */

export interface JsonFieldMapping {
  filter?: (item: Record<string, unknown>) => boolean;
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

export interface GenericJsonApiAdapterConfig {
  name: string;
  endpoint: string;
  track: TrackType;
  idPrefix?: string;
  defaultApplyMethod?: ApplyMethod;
  headers?: Record<string, string>;
  itemsPath?: string;
  mapping?: JsonFieldMapping;
  fetchFn?: typeof fetch;
}

export class GenericJsonApiAdapter implements SourceAdapter {
  readonly name: string;
  readonly track: TrackType;
  protected endpoint: string;
  protected idPrefix: string;
  protected defaultApplyMethod: ApplyMethod;
  protected headers: Record<string, string>;
  protected itemsPath?: string;
  protected mapping?: JsonFieldMapping;
  protected fetchFn: typeof fetch;

  constructor(config: GenericJsonApiAdapterConfig) {
    this.name = config.name;
    this.endpoint = config.endpoint;
    this.track = config.track;
    this.idPrefix = config.idPrefix ?? `${config.name.toLowerCase()}-`;
    this.defaultApplyMethod = config.defaultApplyMethod ?? 'web_form';
    this.headers = config.headers ?? { Accept: 'application/json' };
    this.itemsPath = config.itemsPath;
    this.mapping = config.mapping;
    this.fetchFn = config.fetchFn ?? fetch;
  }

  async poll(): Promise<Opportunity[]> {
    const res = await this.fetchFn(this.endpoint, { headers: this.headers });
    if (!res.ok) {
      throw new Error(`${this.name} API HTTP error ${res.status}: ${res.statusText}`);
    }

    const data: unknown = await res.json();
    let rawItems: unknown[] = [];

    if (this.itemsPath && typeof data === 'object' && data !== null) {
      const parts = this.itemsPath.split('.');
      let current: unknown = data;
      for (const part of parts) {
        if (typeof current === 'object' && current !== null && part in current) {
          current = (current as Record<string, unknown>)[part];
        } else {
          current = undefined;
          break;
        }
      }
      if (Array.isArray(current)) {
        rawItems = current;
      }
    } else if (Array.isArray(data)) {
      rawItems = data;
    }

    const opportunities: Opportunity[] = [];

    for (const raw of rawItems) {
      if (typeof raw !== 'object' || raw === null) {
        continue;
      }
      const item = raw as Record<string, unknown>;

      if (this.mapping?.filter && !this.mapping.filter(item)) {
        continue;
      }

      const sourceId = this.mapping?.id
        ? this.mapping.id(item)
        : String(item.id ?? Math.random().toString(36).substring(2));

      const title = this.mapping?.title
        ? this.mapping.title(item)
        : typeof item.title === 'string'
          ? item.title
          : typeof item.position === 'string'
            ? item.position
            : 'Untitled Role';

      const company = this.mapping?.company
        ? this.mapping.company(item)
        : typeof item.company === 'string'
          ? item.company
          : 'Unknown';

      const description = this.mapping?.description
        ? this.mapping.description(item)
        : typeof item.description === 'string'
          ? item.description
          : '';

      const compensation = this.mapping?.compensation
        ? this.mapping.compensation(item)
        : typeof item.compensation === 'string'
          ? item.compensation
          : '';

      const url = this.mapping?.url
        ? this.mapping.url(item)
        : typeof item.url === 'string'
          ? item.url
          : '';

      let postedAt = new Date();
      if (this.mapping?.postedAt) {
        const d = this.mapping.postedAt(item);
        postedAt = d instanceof Date ? d : new Date(d);
      } else if (typeof item.date === 'string') {
        postedAt = new Date(item.date);
      }

      const track = this.mapping?.track
        ? this.mapping.track(item)
        : this.track;

      const metadata = this.mapping?.metadata
        ? this.mapping.metadata(item)
        : typeof item.metadata === 'object' && item.metadata !== null
          ? (item.metadata as Record<string, unknown>)
          : {};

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
