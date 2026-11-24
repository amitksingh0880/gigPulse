/* v8 ignore start */
import { TrackType } from '../../types/index.js';
import { GenericJsonApiAdapter } from './generic-json.js';
import { isContractOrFreelance } from '../../utils/registry.js';
/* v8 ignore stop */

export interface RemoteOKAdapterOptions {
  apiUrl?: string;
  userAgent?: string;
  track?: TrackType;
  fetchFn?: typeof fetch;
}

export class RemoteOKAdapter extends GenericJsonApiAdapter {
  constructor(options: RemoteOKAdapterOptions = {}) {
    const endpoint = options.apiUrl ?? 'https://remoteok.com/api';
    const userAgent = options.userAgent ?? 'GigPulse/1.0 (https://github.com/gigpulse)';
    const track = options.track ?? 'job';

    super({
      name: 'RemoteOK',
      endpoint,
      track,
      idPrefix: 'remoteok-',
      defaultApplyMethod: 'web_form',
      headers: {
        'User-Agent': userAgent,
        Accept: 'application/json',
      },
      fetchFn: options.fetchFn,
      mapping: {
        filter: (item) => item.id !== undefined && item.id !== null,
        id: (item) => String(item.id),
        title: (item) =>
          typeof item.position === 'string'
            ? item.position
            : typeof item.title === 'string'
              ? item.title
              : 'Untitled Role',
        company: (item) => (typeof item.company === 'string' ? item.company : 'Unknown'),
        description: (item) => (typeof item.description === 'string' ? item.description : ''),
        compensation: (item) => {
          if (typeof item.compensation === 'string' && item.compensation.trim()) {
            return item.compensation.trim();
          }
          const salaryMin = typeof item.salary_min === 'number' ? item.salary_min : undefined;
          const salaryMax = typeof item.salary_max === 'number' ? item.salary_max : undefined;
          if (salaryMin !== undefined && salaryMax !== undefined) {
            return `$${salaryMin.toLocaleString('en-US')} - $${salaryMax.toLocaleString('en-US')}`;
          }
          if (salaryMin !== undefined) {
            return `From $${salaryMin.toLocaleString('en-US')}`;
          }
          if (salaryMax !== undefined) {
            return `Up to $${salaryMax.toLocaleString('en-US')}`;
          }
          return '';
        },
        url: (item) =>
          typeof item.url === 'string'
            ? item.url
            : `https://remoteok.com/remote-jobs/${String(item.id)}`,
        track: (item) => {
          const tags = Array.isArray(item.tags) ? (item.tags as string[]) : [];
          const isContract =
            tags.some((tag) => typeof tag === 'string' && isContractOrFreelance(tag)) ||
            (typeof item.contract_type === 'string' && isContractOrFreelance(item.contract_type));
          return isContract ? 'freelance' : track;
        },
        postedAt: (item) => (typeof item.date === 'string' ? new Date(item.date) : new Date()),
        metadata: (item) => ({
          tags: Array.isArray(item.tags) ? item.tags : [],
          location: typeof item.location === 'string' ? item.location : 'Remote',
        }),
      },
    });
  }
}
