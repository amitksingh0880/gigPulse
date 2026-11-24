/* v8 ignore start */
import { Opportunity, TrackType } from '../types/index.js';
/* v8 ignore stop */

export interface SourceAdapter {
  readonly name: string;
  readonly track: TrackType;
  poll(): Promise<Opportunity[]>;
}

export function isSourceAdapter(obj: unknown): obj is SourceAdapter {
  return (
    typeof obj === 'object' &&
    obj !== null &&
    'name' in obj &&
    'track' in obj &&
    'poll' in obj &&
    typeof (obj as SourceAdapter).poll === 'function'
  );
}
