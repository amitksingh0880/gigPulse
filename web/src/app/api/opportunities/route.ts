import { getDatabase } from '@/lib/db';
import { handleGetOpportunities } from '@gigpulse/server/handlers.js';

export async function GET(request: Request): Promise<Response> {
  const db = getDatabase();
  return handleGetOpportunities(request, db);
}
