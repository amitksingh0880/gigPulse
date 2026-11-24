/* v8 ignore start */
import Parser from 'rss-parser';
import { TrackType } from '../../types/index.js';
import { GenericRssAdapter } from './generic-rss.js';
/* v8 ignore stop */

export interface WeWorkRemotelyAdapterOptions {
  feedUrl?: string;
  track?: TrackType;
  parser?: Parser;
}

export class WeWorkRemotelyAdapter extends GenericRssAdapter {
  constructor(options: WeWorkRemotelyAdapterOptions = {}) {
    const feedUrl =
      options.feedUrl ?? 'https://weworkremotely.com/categories/remote-programming-jobs.rss';
    const track = options.track ?? 'job';

    super({
      name: 'WeWorkRemotely',
      feedUrl,
      track,
      idPrefix: 'wwr-',
      defaultApplyMethod: 'web_form',
      parser: options.parser,
      mapping: {
        id: (item) =>
          String(item.guid || item.id || item.link || Math.random().toString(36).substring(2)),
        company: (item) => {
          let company =
            typeof item.creator === 'string'
              ? item.creator
              : typeof item['dc:creator'] === 'string'
                ? (item['dc:creator'] as string)
                : 'Unknown';

          if (typeof item.title === 'string' && item.title.includes(':')) {
            const colonIndex = item.title.indexOf(':');
            const companyPart = item.title.substring(0, colonIndex).trim();
            if (companyPart) {
              company = companyPart;
            }
          }
          return company;
        },
        title: (item) => {
          let title = typeof item.title === 'string' ? item.title : 'Untitled Role';
          if (typeof item.title === 'string' && item.title.includes(':')) {
            const colonIndex = item.title.indexOf(':');
            const titlePart = item.title.substring(colonIndex + 1).trim();
            title = titlePart || 'Untitled Role';
          }
          return title;
        },
        description: (item) =>
          typeof item.contentSnippet === 'string'
            ? item.contentSnippet
            : typeof item.content === 'string'
              ? (item.content as string)
              : typeof item.summary === 'string'
                ? (item.summary as string)
                : '',
        url: (item) => (typeof item.link === 'string' ? item.link : ''),
        metadata: (item) => ({
          categories: Array.isArray(item.categories) ? item.categories : [],
          guid: item.guid,
        }),
      },
    });
  }
}
