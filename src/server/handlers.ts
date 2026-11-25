/* v8 ignore start */
import { DatabaseService } from '../db/database.js';
import {
  OpportunityFilter,
  EvaluationStatus,
  UserProfile,
  TrackType,
} from '../types/index.js';
import { VALID_EVALUATION_STATUSES } from '../utils/registry.js';
import { formatOpportunitiesCsv } from './export.js';
/* v8 ignore stop */

interface StatusRequestBody {
  status?: string;
  notes?: string;
}

/**
 * GET /api/opportunities: returns filtered and paginated opportunities with evaluations.
 */
export async function handleGetOpportunities(
  request: Request,
  db: DatabaseService
): Promise<Response> {
  try {
    const url = new URL(request.url);
    const trackParam = url.searchParams.get('track');
    const platformParam = url.searchParams.get('platform');
    const statusParam = url.searchParams.get('status');
    const searchParam = url.searchParams.get('search');
    const limitParam = url.searchParams.get('limit');
    const offsetParam = url.searchParams.get('offset');

    const filter: OpportunityFilter = {};

    if (trackParam && trackParam.toLowerCase() !== 'all') {
      filter.track = trackParam as TrackType;
    }
    if (platformParam) {
      filter.platform = platformParam;
    }
    if (statusParam) {
      filter.status = statusParam as EvaluationStatus;
    }
    if (searchParam) {
      filter.search = searchParam;
    }
    if (limitParam) {
      const parsedLimit = parseInt(limitParam, 10);
      if (!isNaN(parsedLimit)) filter.limit = parsedLimit;
    }
    if (offsetParam) {
      const parsedOffset = parseInt(offsetParam, 10);
      if (!isNaN(parsedOffset)) filter.offset = parsedOffset;
    }

    const opportunities = db.getOpportunities(filter);

    return Response.json({
      success: true,
      opportunities,
      count: opportunities.length,
      total: opportunities.length,
      limit: filter.limit,
      offset: filter.offset,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to retrieve opportunities';
    return Response.json({ success: false, error: message }, { status: 500 });
  }
}

/**
 * POST /api/opportunities/:id/status: updates evaluation pipeline status and notes.
 */
export async function handleUpdateStatus(
  request: Request,
  id: string,
  db: DatabaseService
): Promise<Response> {
  try {
    let body: StatusRequestBody;
    try {
      body = (await request.json()) as StatusRequestBody;
    } catch {
      return Response.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
    }

    if (!body || typeof body !== 'object' || !body.status) {
      return Response.json(
        { success: false, error: 'Missing required status field' },
        { status: 400 }
      );
    }

    const statusValue = body.status as EvaluationStatus;
    if (!VALID_EVALUATION_STATUSES.includes(statusValue)) {
      return Response.json(
        {
          success: false,
          error: `Invalid status: "${body.status}". Must be one of: ${VALID_EVALUATION_STATUSES.join(
            ', '
          )}`,
        },
        { status: 400 }
      );
    }

    db.updateStatus(id, statusValue, body.notes);

    return Response.json({
      success: true,
      id,
      status: statusValue,
      notes: body.notes ?? null,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update opportunity status';
    if (message.includes('Opportunity not found')) {
      return Response.json({ success: false, error: message }, { status: 404 });
    }
    return Response.json({ success: false, error: message }, { status: 500 });
  }
}

/**
 * GET /api/export/excel and /api/export/csv: streams CSV formatted data with complete 15 columns.
 */
export async function handleExportCsv(
  request: Request,
  db: DatabaseService
): Promise<Response> {
  try {
    const url = new URL(request.url);
    const trackParam = url.searchParams.get('track');
    const platformParam = url.searchParams.get('platform');
    const statusParam = url.searchParams.get('status');
    const searchParam = url.searchParams.get('search');

    const filter: OpportunityFilter = {};
    if (trackParam && trackParam.toLowerCase() !== 'all') {
      filter.track = trackParam as TrackType;
    }
    if (platformParam) {
      filter.platform = platformParam;
    }
    if (statusParam) {
      filter.status = statusParam as EvaluationStatus;
    }
    if (searchParam) {
      filter.search = searchParam;
    }

    const opportunities = db.getOpportunities(filter);
    const csvContent = formatOpportunitiesCsv(opportunities);
    const timestamp = new Date().toISOString().slice(0, 10);

    return new Response(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="gigpulse-opportunities-${timestamp}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to export opportunities';
    return Response.json({ success: false, error: message }, { status: 500 });
  }
}

/**
 * GET /api/profile: reads candidate user profile from DatabaseService.
 */
export async function handleGetProfile(
  _request: Request,
  db: DatabaseService
): Promise<Response> {
  try {
    const profile = db.getUserProfile('default');
    const defaultProfile: UserProfile = {
      skills: [],
      resumeSummary: '',
      projects: [],
      preferredTech: [],
    };

    return Response.json({
      success: true,
      profile: profile ?? defaultProfile,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to retrieve profile';
    return Response.json({ success: false, error: message }, { status: 500 });
  }
}

/**
 * PUT /api/profile: validates and saves candidate user profile to DatabaseService.
 */
export async function handleUpdateProfile(
  request: Request,
  db: DatabaseService
): Promise<Response> {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
    }

    if (!body || typeof body !== 'object') {
      return Response.json(
        { success: false, error: 'Invalid profile payload: expected object' },
        { status: 400 }
      );
    }

    const profileCandidate = body as Record<string, unknown>;

    if (!Array.isArray(profileCandidate.skills)) {
      return Response.json(
        { success: false, error: 'Invalid profile payload: skills must be an array' },
        { status: 400 }
      );
    }

    const userProfile: UserProfile = {
      skills: (profileCandidate.skills as unknown[]).map(String),
      resumeSummary: typeof profileCandidate.resumeSummary === 'string' ? profileCandidate.resumeSummary : '',
      projects: Array.isArray(profileCandidate.projects)
        ? (profileCandidate.projects as UserProfile['projects'])
        : [],
      preferredTech: Array.isArray(profileCandidate.preferredTech)
        ? (profileCandidate.preferredTech as unknown[]).map(String)
        : [],
      minBudget: typeof profileCandidate.minBudget === 'number' ? profileCandidate.minBudget : undefined,
      targetCompensation:
        typeof profileCandidate.targetCompensation === 'string'
          ? profileCandidate.targetCompensation
          : undefined,
    };

    db.saveUserProfile(userProfile, 'default');

    return Response.json({
      success: true,
      profile: userProfile,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to save profile';
    return Response.json({ success: false, error: message }, { status: 500 });
  }
}
