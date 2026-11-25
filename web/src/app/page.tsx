import Link from 'next/link';
import { getDatabase } from '@/lib/db';
import {
  Sparkles,
  Briefcase,
  Send,
  Users,
  Trophy,
  ArrowRight,
  TrendingUp,
  Table2,
} from 'lucide-react';
import { StatusBadge } from '@/components/StatusBadge';
import { OpportunityWithEval } from '@gigpulse/types/index';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const db = getDatabase();
  const opportunities: OpportunityWithEval[] = db.getOpportunities({ limit: 100 });

  // Calculate real-time KPI metrics
  const totalDiscovered = opportunities.length;
  const appliedCount = opportunities.filter((o) => o.status === 'APPLIED').length;
  const interviewingCount = opportunities.filter((o) => o.status === 'INTERVIEWING').length;
  const wonCount = opportunities.filter((o) => o.status === 'WON').length;
  const closedCount = opportunities.filter((o) => o.status === 'CLOSED').length;
  const activeLeads = opportunities.filter(
    (o) => o.status === 'ALERTED' || o.status === 'DISCOVERED'
  ).length;

  const resolved = wonCount + closedCount;
  const winRate = resolved > 0 ? Math.round((wonCount / resolved) * 100) : 0;

  const recentOpps = opportunities.slice(0, 8);

  const kpis = [
    {
      label: 'Total Discovered',
      value: totalDiscovered,
      change: `${activeLeads} active leads`,
      icon: Briefcase,
      color: 'text-blue-400',
      bg: 'bg-blue-950/40 border-blue-900/50',
    },
    {
      label: 'Applications Dispatched',
      value: appliedCount,
      change: '1-Click & email outreach',
      icon: Send,
      color: 'text-purple-400',
      bg: 'bg-purple-950/40 border-purple-900/50',
    },
    {
      label: 'Interviewing Pipeline',
      value: interviewingCount,
      change: 'Active conversations',
      icon: Users,
      color: 'text-indigo-400',
      bg: 'bg-indigo-950/40 border-indigo-900/50',
    },
    {
      label: 'Opportunities Won',
      value: wonCount,
      change: `Win Rate: ${winRate}%`,
      icon: Trophy,
      color: 'text-emerald-400',
      bg: 'bg-emerald-950/40 border-emerald-900/50',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <div className="relative overflow-hidden p-8 rounded-2xl bg-gradient-to-r from-blue-950/60 via-slate-900 to-indigo-950/60 border border-slate-800 shadow-2xl">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono text-blue-400 bg-blue-950/80 border border-blue-800/80">
              <Sparkles className="w-3.5 h-3.5 text-blue-400" />
              <span>AI-Powered Autonomous Lead Pipeline</span>
            </div>
            <h1 className="text-3xl font-extrabold text-white tracking-tight">
              GigPulse Dispatch Engine
            </h1>
            <p className="text-slate-400 text-sm max-w-xl leading-relaxed">
              Real-time monitoring across RemoteOK, HackerNews, WeWorkRemotely, and RSS feeds with
              instant evaluation, custom synthesis proposals, and 1-click dispatch.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/excel"
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white transition shadow-lg shadow-blue-600/30"
            >
              <Table2 className="w-4 h-4" />
              <span>Open Excel Data Grid</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <div
              key={idx}
              className={`p-5 rounded-xl border bg-[#0d1321] transition hover:border-slate-700 shadow-md ${kpi.bg}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400 uppercase tracking-wider font-mono">
                  {kpi.label}
                </span>
                <div className={`p-2 rounded-lg bg-slate-900/80 ${kpi.color}`}>
                  <Icon className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-4 flex items-baseline gap-2">
                <span className="text-3xl font-bold font-mono text-white tracking-tight">
                  {kpi.value}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-400 font-mono">{kpi.change}</p>
            </div>
          );
        })}
      </div>

      {/* Live Recent Feed */}
      <div className="p-6 rounded-2xl bg-[#0d1321] border border-slate-800 shadow-xl space-y-4">
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-blue-400" />
              Recent High-Fit Opportunities
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Latest opportunities ingested and evaluated by the intelligence layer
            </p>
          </div>
          <Link
            href="/excel"
            className="text-xs font-mono text-blue-400 hover:text-blue-300 flex items-center gap-1 transition"
          >
            <span>View All in Excel Grid</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="divide-y divide-slate-800/80">
          {recentOpps.length === 0 ? (
            <div className="py-12 text-center text-slate-500 font-mono text-sm">
              No opportunities discovered yet. Start the poller to populate the feed.
            </div>
          ) : (
            recentOpps.map((opp) => (
              <div
                key={opp.id}
                className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-800/30 px-3 -mx-3 rounded-lg transition"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <StatusBadge status={opp.status} />
                    <span className="text-[11px] font-mono uppercase text-slate-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                      {opp.platform}
                    </span>
                    <span className="text-[11px] font-mono uppercase text-purple-400 bg-purple-950/40 px-2 py-0.5 rounded border border-purple-900/50">
                      {opp.track}
                    </span>
                    {typeof opp.score === 'number' && (
                      <span
                        className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded ${
                          opp.score >= 85
                            ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                            : 'bg-slate-900 text-slate-300 border border-slate-800'
                        }`}
                      >
                        Score: {opp.score}%
                      </span>
                    )}
                  </div>
                  <h3 className="font-semibold text-white text-sm hover:text-blue-400 transition">
                    {opp.title}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {opp.company} • {opp.compensation || 'Compensation undisclosed'}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <Link
                    href="/excel"
                    className="px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
                  >
                    Manage
                  </Link>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
