import { getDatabase } from '@/lib/db';
import { handleGetProfile, handleUpdateProfile } from '@gigpulse/server/handlers.js';

export async function GET(request: Request): Promise<Response> {
  const db = getDatabase();
  return handleGetProfile(request, db);
}

export async function PUT(request: Request): Promise<Response> {
  const db = getDatabase();
  return handleUpdateProfile(request, db);
}
