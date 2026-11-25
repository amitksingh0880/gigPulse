import { getDatabase } from '@/lib/db';
import { handleUpdateStatus } from '@gigpulse/server/handlers.js';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  const db = getDatabase();
  const { id } = await context.params;
  return handleUpdateStatus(request, id, db);
}
