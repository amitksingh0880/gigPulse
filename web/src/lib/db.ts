import path from 'path';
import { DatabaseService } from '@gigpulse/db/database.js';

let dbInstance: DatabaseService | null = null;

export function getDatabase(): DatabaseService {
  if (!dbInstance) {
    const dbPath = process.env.DATABASE_PATH || path.resolve(process.cwd(), '../gigpulse.db');
    dbInstance = new DatabaseService(dbPath);
    try {
      dbInstance.init();
    } catch {
      // already initialized
    }
  }
  return dbInstance;
}
