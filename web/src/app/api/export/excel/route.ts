import { getDatabase } from '@/lib/db';
import { handleExportCsv } from '@gigpulse/server/handlers.js';

export async function GET(request: Request): Promise<Response> {
  const db = getDatabase();
  return handleExportCsv(request, db);
}
