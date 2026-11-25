import { getDatabase } from '@/lib/db';
import { ExcelGrid } from '@/components/ExcelGrid';
import { Table2 } from 'lucide-react';
import { OpportunityWithEval } from '@gigpulse/types/index';

export const dynamic = 'force-dynamic';

export default async function ExcelPage() {
  const db = getDatabase();
  const opportunities: OpportunityWithEval[] = db.getOpportunities({ limit: 500 });

  // Map to serializable OpportunityItem
  const items = opportunities.map((opp) => ({
    id: opp.id,
    sourceId: opp.sourceId,
    platform: opp.platform,
    track: opp.track,
    title: opp.title,
    company: opp.company,
    description: opp.description,
    compensation: opp.compensation,
    url: opp.url,
    applyMethod: opp.applyMethod,
    postedAt: opp.postedAt instanceof Date ? opp.postedAt.toISOString() : String(opp.postedAt),
    createdAt: opp.createdAt instanceof Date ? opp.createdAt.toISOString() : String(opp.createdAt || ''),
    score: opp.score,
    status: opp.status,
    fitReason: opp.fitReason,
    proposalText: opp.proposalText,
    screeningAnswersJson: opp.screeningAnswersJson,
    notes: opp.notes,
  }));

  return (
    <div className="space-y-4">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-white flex items-center gap-2.5">
            <Table2 className="w-6 h-6 text-blue-500" />
            Dedicated Excel Data Grid
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Spreadsheet-style control center for filtering, reviewing AI proposals, and updating pipeline status.
          </p>
        </div>
      </div>

      {/* Main Grid */}
      <ExcelGrid initialOpportunities={items} />
    </div>
  );
}
