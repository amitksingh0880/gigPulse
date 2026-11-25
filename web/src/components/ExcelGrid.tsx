'use client';

import React, { useState, useMemo } from 'react';
import {
  Search,
  ArrowUpDown,
  Download,
  Filter,
  ExternalLink,
  ChevronDown,
  Sparkles,
  FileSpreadsheet,
} from 'lucide-react';
import { ProposalDrawer, OpportunityItem } from './ProposalDrawer';
import { StatusBadge, StatusType } from './StatusBadge';
import { VALID_EVALUATION_STATUSES, extractNumericBudget } from '@gigpulse/utils/registry';

interface ExcelGridProps {
  initialOpportunities: OpportunityItem[];
}

type SortField = 'postedAt' | 'score' | 'compensation';
type SortOrder = 'asc' | 'desc';

export const ExcelGrid: React.FC<ExcelGridProps> = ({ initialOpportunities }) => {
  const [opportunities, setOpportunities] = useState<OpportunityItem[]>(initialOpportunities);
  const [trackFilter, setTrackFilter] = useState<'all' | 'freelance' | 'job'>('all');
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [sortField, setSortField] = useState<SortField>('postedAt');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');

  const [selectedOpportunity, setSelectedOpportunity] = useState<OpportunityItem | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Derive unique platforms
  const platforms = useMemo(() => {
    const set = new Set<string>();
    opportunities.forEach((o) => {
      if (o.platform) set.add(o.platform);
    });
    return Array.from(set).sort();
  }, [opportunities]);

  // Handle live status updates
  const handleInlineStatusChange = async (id: string, newStatus: StatusType, notes?: string) => {
    try {
      const res = await fetch(`/api/opportunities/${encodeURIComponent(id)}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus, notes }),
      });
      if (res.ok) {
        setOpportunities((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, status: newStatus, notes: notes ?? item.notes } : item
          )
        );
        if (selectedOpportunity && selectedOpportunity.id === id) {
          setSelectedOpportunity((prev) =>
            prev ? { ...prev, status: newStatus, notes: notes ?? prev.notes } : null
          );
        }
      }
    } catch {
      // ignore
    }
  };

  // Filter & Sort
  const filteredOpportunities = useMemo(() => {
    return opportunities
      .filter((item) => {
        // Track filter
        if (trackFilter !== 'all' && item.track !== trackFilter) {
          return false;
        }
        // Platform filter
        if (platformFilter !== 'all' && item.platform !== platformFilter) {
          return false;
        }
        // Status filter
        if (statusFilter !== 'all' && item.status !== statusFilter) {
          return false;
        }
        // Search query
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchTitle = item.title?.toLowerCase().includes(q);
          const matchCompany = item.company?.toLowerCase().includes(q);
          const matchDesc = item.description?.toLowerCase().includes(q);
          if (!matchTitle && !matchCompany && !matchDesc) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortField === 'postedAt') {
          const dateA = new Date(a.postedAt || 0).getTime();
          const dateB = new Date(b.postedAt || 0).getTime();
          return sortOrder === 'asc' ? dateA - dateB : dateB - dateA;
        }
        if (sortField === 'score') {
          const scoreA = a.score ?? -1;
          const scoreB = b.score ?? -1;
          return sortOrder === 'asc' ? scoreA - scoreB : scoreB - scoreA;
        }
        if (sortField === 'compensation') {
          const numA = extractNumericBudget(a.compensation) ?? 0;
          const numB = extractNumericBudget(b.compensation) ?? 0;
          return sortOrder === 'asc' ? numA - numB : numB - numA;
        }
        return 0;
      });
  }, [opportunities, trackFilter, platformFilter, statusFilter, searchQuery, sortField, sortOrder]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('desc');
    }
  };

  const handleRowClick = (opp: OpportunityItem) => {
    setSelectedOpportunity(opp);
    setIsDrawerOpen(true);
  };

  const getExportUrl = () => {
    const params = new URLSearchParams();
    if (trackFilter !== 'all') params.set('track', trackFilter);
    if (platformFilter !== 'all') params.set('platform', platformFilter);
    if (statusFilter !== 'all') params.set('status', statusFilter);
    if (searchQuery.trim()) params.set('search', searchQuery.trim());
    const qs = params.toString();
    return `/api/export/excel${qs ? `?${qs}` : ''}`;
  };

  return (
    <div className="flex flex-col h-full space-y-4">
      {/* Spreadsheet Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-[#0d1321] border border-slate-800 rounded-xl shadow-lg">
        {/* Left Toolbar Controls */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Track Toggle */}
          <div className="flex items-center rounded-lg bg-slate-900 border border-slate-800 p-0.5 text-xs font-medium">
            <button
              onClick={() => setTrackFilter('all')}
              className={`px-3 py-1.5 rounded-md transition ${
                trackFilter === 'all'
                  ? 'bg-blue-600 text-white font-semibold shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              All Tracks
            </button>
            <button
              onClick={() => setTrackFilter('freelance')}
              className={`px-3 py-1.5 rounded-md transition ${
                trackFilter === 'freelance'
                  ? 'bg-blue-600 text-white font-semibold shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Freelance
            </button>
            <button
              onClick={() => setTrackFilter('job')}
              className={`px-3 py-1.5 rounded-md transition ${
                trackFilter === 'job'
                  ? 'bg-blue-600 text-white font-semibold shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Full-Time Jobs
            </button>
          </div>

          {/* Platform Filter */}
          <div className="relative">
            <select
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
              className="appearance-none pl-3 pr-8 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded-lg text-slate-300 focus:outline-none focus:border-blue-500 font-mono"
            >
              <option value="all">All Platforms ({opportunities.length})</option>
              {platforms.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-2 pointer-events-none" />
          </div>

          {/* Status Filter */}
          <div className="relative">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="appearance-none pl-3 pr-8 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded-lg text-slate-300 focus:outline-none focus:border-blue-500 font-mono"
            >
              <option value="all">All Statuses</option>
              {VALID_EVALUATION_STATUSES.map((st: string) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-2 pointer-events-none" />
          </div>

          {/* Search Input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search keyword, company, tech..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 w-64"
            />
          </div>
        </div>

        {/* Right Toolbar: Export Button */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-400 font-mono">
            Showing <strong className="text-white">{filteredOpportunities.length}</strong> / {opportunities.length}
          </span>
          <a
            href={getExportUrl()}
            download
            className="flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition shadow-sm hover:shadow-emerald-500/20"
          >
            <Download className="w-3.5 h-3.5" />
            <span>📥 Export to Excel / CSV</span>
          </a>
        </div>
      </div>

      {/* Spreadsheet Table Container */}
      <div className="border border-slate-800 rounded-xl overflow-hidden bg-[#0a0f1d] shadow-xl flex-1 flex flex-col min-h-[500px]">
        <div className="overflow-x-auto flex-1">
          <table className="w-full text-left border-collapse table-auto">
            {/* Header */}
            <thead>
              <tr className="bg-[#0e1626] border-b border-slate-800 text-[11px] font-mono uppercase tracking-wider text-slate-400 select-none">
                <th className="py-3 px-4 w-12 text-center border-r border-slate-800/80">#</th>
                <th className="py-3 px-4 min-w-[280px] border-r border-slate-800/80">Opportunity / Title</th>
                <th className="py-3 px-3 w-28 border-r border-slate-800/80">Platform</th>
                <th className="py-3 px-3 w-24 border-r border-slate-800/80">Track</th>
                <th
                  className="py-3 px-3 w-32 cursor-pointer hover:bg-slate-800/60 transition border-r border-slate-800/80"
                  onClick={() => toggleSort('compensation')}
                >
                  <div className="flex items-center gap-1.5">
                    <span>Comp</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-500" />
                  </div>
                </th>
                <th
                  className="py-3 px-3 w-24 cursor-pointer hover:bg-slate-800/60 transition border-r border-slate-800/80"
                  onClick={() => toggleSort('score')}
                >
                  <div className="flex items-center gap-1.5">
                    <span>Score</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-500" />
                  </div>
                </th>
                <th className="py-3 px-4 w-40 border-r border-slate-800/80">Status</th>
                <th
                  className="py-3 px-3 w-28 cursor-pointer hover:bg-slate-800/60 transition border-r border-slate-800/80"
                  onClick={() => toggleSort('postedAt')}
                >
                  <div className="flex items-center gap-1.5">
                    <span>Posted</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-500" />
                  </div>
                </th>
                <th className="py-3 px-3 w-20 text-center">Action</th>
              </tr>
            </thead>

            {/* Body */}
            <tbody className="divide-y divide-slate-800/70 text-xs text-slate-300 font-sans">
              {filteredOpportunities.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-16 text-center text-slate-500 font-mono">
                    <FileSpreadsheet className="w-10 h-10 mx-auto mb-2 text-slate-600" />
                    No matching opportunities found. Adjust your search or filters.
                  </td>
                </tr>
              ) : (
                filteredOpportunities.map((opp, idx) => {
                  const score = opp.score;
                  return (
                    <tr
                      key={opp.id}
                      onClick={() => handleRowClick(opp)}
                      className="hover:bg-slate-800/40 cursor-pointer transition-colors group"
                    >
                      {/* Index */}
                      <td className="py-2.5 px-3 text-center font-mono text-[11px] text-slate-500 border-r border-slate-800/60">
                        {idx + 1}
                      </td>

                      {/* Title & Company */}
                      <td className="py-2.5 px-4 border-r border-slate-800/60">
                        <div className="font-semibold text-white group-hover:text-blue-400 transition leading-snug line-clamp-1">
                          {opp.title}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                          {opp.company || 'Unknown Company'}
                        </div>
                      </td>

                      {/* Platform */}
                      <td className="py-2.5 px-3 border-r border-slate-800/60">
                        <span className="font-mono text-[11px] uppercase text-slate-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                          {opp.platform}
                        </span>
                      </td>

                      {/* Track */}
                      <td className="py-2.5 px-3 border-r border-slate-800/60">
                        <span
                          className={`font-mono text-[11px] uppercase px-1.5 py-0.5 rounded ${
                            opp.track === 'freelance'
                              ? 'text-purple-400 bg-purple-950/40 border border-purple-900/50'
                              : 'text-cyan-400 bg-cyan-950/40 border border-cyan-900/50'
                          }`}
                        >
                          {opp.track}
                        </span>
                      </td>

                      {/* Compensation */}
                      <td className="py-2.5 px-3 font-mono font-medium text-emerald-400 border-r border-slate-800/60 truncate">
                        {opp.compensation || '—'}
                      </td>

                      {/* Score */}
                      <td className="py-2.5 px-3 border-r border-slate-800/60 font-mono">
                        {typeof score === 'number' ? (
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-bold ${
                              score >= 85
                                ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-800/70'
                                : score >= 70
                                ? 'bg-amber-950/80 text-amber-400 border border-amber-800/70'
                                : 'bg-slate-900 text-slate-400 border border-slate-800'
                            }`}
                          >
                            {score}%
                          </span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>

                      {/* Inline Status Dropdown Editor */}
                      <td
                        className="py-2 px-3 border-r border-slate-800/60"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <select
                          value={opp.status || 'DISCOVERED'}
                          onChange={(e) =>
                            handleInlineStatusChange(opp.id, e.target.value as StatusType)
                          }
                          className="w-full text-xs font-mono font-medium py-1 px-2 rounded bg-slate-900 border border-slate-700/80 text-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer"
                        >
                          {VALID_EVALUATION_STATUSES.map((st: string) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Posted At */}
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400 border-r border-slate-800/60">
                        {opp.postedAt ? new Date(opp.postedAt).toLocaleDateString() : '—'}
                      </td>

                      {/* Action */}
                      <td
                        className="py-2.5 px-3 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <a
                          href={opp.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition"
                          title="Open original listing"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Slide-Over Proposal Drawer */}
      <ProposalDrawer
        opportunity={selectedOpportunity}
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        onStatusUpdate={handleInlineStatusChange}
      />
    </div>
  );
};
