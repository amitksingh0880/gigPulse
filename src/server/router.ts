/* v8 ignore start */
import { DatabaseService } from '../db/database.js';
import {
  handleGetOpportunities,
  handleUpdateStatus,
  handleExportCsv,
  handleGetProfile,
  handleUpdateProfile,
} from './handlers.js';
/* v8 ignore stop */

const STATUS_ROUTE_REGEX = /^\/api\/opportunities\/([^/]+)\/status\/?$/;

/**
 * Central API router dispatching standard web Request to appropriate handler.
 */
export async function handleApiRequest(
  request: Request,
  db: DatabaseService
): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method.toUpperCase();

  // GET /api/opportunities
  if (pathname === '/api/opportunities') {
    if (method === 'GET') {
      return handleGetOpportunities(request, db);
    }
    return Response.json({ success: false, error: 'Method Not Allowed' }, { status: 404 });
  }

  // POST /api/opportunities/:id/status
  const statusMatch = pathname.match(STATUS_ROUTE_REGEX);
  if (statusMatch) {
    const id = statusMatch[1];
    if (method === 'POST') {
      return handleUpdateStatus(request, id, db);
    }
    return Response.json({ success: false, error: 'Method Not Allowed' }, { status: 404 });
  }

  // GET /api/export/excel and /api/export/csv
  if (pathname === '/api/export/excel' || pathname === '/api/export/csv') {
    if (method === 'GET') {
      return handleExportCsv(request, db);
    }
    return Response.json({ success: false, error: 'Method Not Allowed' }, { status: 404 });
  }

  // GET / PUT /api/profile
  if (pathname === '/api/profile') {
    if (method === 'GET') {
      return handleGetProfile(request, db);
    }
    if (method === 'PUT') {
      return handleUpdateProfile(request, db);
    }
    return Response.json({ success: false, error: 'Method Not Allowed' }, { status: 404 });
  }

  // 404 fallback
  return Response.json({ success: false, error: 'Not Found' }, { status: 404 });
}
