/* v8 ignore start */
import { Opportunity } from '../types/index.js';
import { SourceAdapter } from './adapter.js';
import { DatabaseService } from '../db/database.js';
/* v8 ignore stop */

export class PollerEngine {
  private adapters: SourceAdapter[] = [];

  /**
   * Registers a source adapter with the poller engine.
   */
  registerAdapter(adapter: SourceAdapter): void {
    this.adapters.push(adapter);
  }

  /**
   * Returns list of currently registered adapters.
   */
  getRegisteredAdapters(): SourceAdapter[] {
    return [...this.adapters];
  }

  /**
   * Polls all registered adapters with error isolation.
   * If a DatabaseService is provided, it filters out already seen opportunities
   * and saves newly discovered ones to the database.
   */
  async pollAll(db?: DatabaseService): Promise<Opportunity[]> {
    const results: Opportunity[] = [];

    for (const adapter of this.adapters) {
      try {
        const opps = await adapter.poll();
        if (Array.isArray(opps)) {
          for (const opp of opps) {
            if (db) {
              const seen = db.isOpportunitySeen(opp.sourceId, opp.platform);
              if (!seen) {
                db.saveOpportunity(opp);
                results.push(opp);
              }
            } else {
              results.push(opp);
            }
          }
        }
      } catch (err) {
        console.error(`[PollerEngine] Error polling adapter ${adapter.name}:`, err);
      }
    }

    return results;
  }
}
