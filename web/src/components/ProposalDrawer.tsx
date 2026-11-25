'use client';

import React, { useState, useEffect } from 'react';
import { X, ExternalLink, Save, CheckCircle2, FileText, HelpCircle, Briefcase, DollarSign, Calendar } from 'lucide-react';
import { StatusBadge, StatusType } from './StatusBadge';
import { VALID_EVALUATION_STATUSES } from '@gigpulse/utils/registry';

export interface OpportunityItem {
  id: string;
  sourceId: string;
  platform: string;
  track: 'freelance' | 'job';
  title: string;
  company: string;
  description: string;
  compensation: string;
  url: string;
  applyMethod: 'direct_email' | 'web_form' | 'marketplace_bid';
  postedAt: string;
  createdAt?: string;
  score?: number | null;
  status?: StatusType | null;
  fitReason?: string | null;
  proposalText?: string | null;
  screeningAnswersJson?: string | null;
  notes?: string | null;
}

interface ProposalDrawerProps {
  opportunity: OpportunityItem | null;
  isOpen: boolean;
  onClose: () => void;
  onStatusUpdate?: (id: string, newStatus: StatusType, notes?: string) => Promise<void>;
}

export const ProposalDrawer: React.FC<ProposalDrawerProps> = ({
  opportunity,
  isOpen,
  onClose,
  onStatusUpdate,
}) => {
  const [currentStatus, setCurrentStatus] = useState<StatusType>('DISCOVERED');
  const [currentNotes, setCurrentNotes] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    if (opportunity) {
      setCurrentStatus((opportunity.status || 'DISCOVERED') as StatusType);
      setCurrentNotes(opportunity.notes || '');
      setSaveSuccess(false);
    }
  }, [opportunity]);

  if (!isOpen || !opportunity) return null;

  let parsedScreening: Record<string, string> = {};
  if (opportunity.screeningAnswersJson) {
    try {
      parsedScreening = JSON.parse(opportunity.screeningAnswersJson);
    } catch {
      // ignore
    }
  }

  const handleSave = async () => {
    if (!onStatusUpdate) return;
    setIsSaving(true);
    try {
      await onStatusUpdate(opportunity.id, currentStatus, currentNotes);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/60 backdrop-blur-sm transition-opacity">
      <div className="absolute inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-2xl bg-[#0d1321] border-l border-slate-800 shadow-2xl flex flex-col">
          {/* Header */}
          <div className="flex items-start justify-between p-6 border-b border-slate-800 bg-[#090d16]">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <StatusBadge status={currentStatus} />
                <span className="text-xs uppercase font-mono text-slate-400 bg-slate-800/80 px-2 py-0.5 rounded">
                  {opportunity.platform}
                </span>
                <span className="text-xs uppercase font-mono text-slate-400 bg-slate-800/80 px-2 py-0.5 rounded">
                  {opportunity.track}
                </span>
                {typeof opportunity.score === 'number' && (
                  <span
                    className={`text-xs font-mono font-bold px-2 py-0.5 rounded ${
                      opportunity.score >= 85
                        ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                        : opportunity.score >= 70
                        ? 'bg-amber-950 text-amber-400 border border-amber-800'
                        : 'bg-rose-950 text-rose-400 border border-rose-800'
                    }`}
                  >
                    Match: {opportunity.score}%
                  </span>
                )}
              </div>
              <h2 className="text-lg font-bold text-white leading-tight">{opportunity.title}</h2>
              <p className="text-sm text-slate-400 mt-0.5">{opportunity.company}</p>
            </div>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1 rounded-md hover:bg-slate-800 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* Meta badges */}
            <div className="grid grid-cols-3 gap-3 p-3.5 rounded-lg bg-slate-900/60 border border-slate-800 text-xs">
              <div className="flex items-center gap-2 text-slate-300">
                <DollarSign className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="truncate">{opportunity.compensation || 'Unspecified'}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-300">
                <Briefcase className="w-4 h-4 text-blue-400 shrink-0" />
                <span className="truncate">{opportunity.applyMethod}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-300">
                <Calendar className="w-4 h-4 text-purple-400 shrink-0" />
                <span className="truncate">{opportunity.postedAt ? new Date(opportunity.postedAt).toLocaleDateString() : 'N/A'}</span>
              </div>
            </div>

            {/* Fit Reason */}
            {opportunity.fitReason && (
              <div className="p-4 rounded-lg bg-blue-950/30 border border-blue-900/40">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-blue-400 mb-1.5">
                  AI Fit Assessment
                </h3>
                <p className="text-sm text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {opportunity.fitReason}
                </p>
              </div>
            )}

            {/* Generated Proposal */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-blue-400" />
                  Synthesized Proposal / Cover Letter
                </h3>
                {opportunity.proposalText && (
                  <button
                    onClick={() => navigator.clipboard.writeText(opportunity.proposalText || '')}
                    className="text-xs text-blue-400 hover:text-blue-300 transition"
                  >
                    Copy Proposal
                  </button>
                )}
              </div>
              <div className="p-4 rounded-lg bg-slate-900/80 border border-slate-800 text-sm text-slate-200 whitespace-pre-wrap leading-relaxed font-sans max-h-64 overflow-y-auto">
                {opportunity.proposalText || 'No proposal generated yet.'}
              </div>
            </div>

            {/* Screening Answers */}
            {Object.keys(parsedScreening).length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
                  Screening Questions & Answers
                </h3>
                <div className="space-y-2">
                  {Object.entries(parsedScreening).map(([q, a], idx) => (
                    <div key={idx} className="p-3 rounded-lg bg-slate-900/50 border border-slate-800 text-xs">
                      <p className="font-semibold text-slate-300 mb-1">Q: {q}</p>
                      <p className="text-slate-400">A: {a}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Description */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Original Job Description
              </h3>
              <div className="p-4 rounded-lg bg-slate-900/40 border border-slate-800/80 text-xs text-slate-400 whitespace-pre-wrap max-h-48 overflow-y-auto leading-relaxed">
                {opportunity.description}
              </div>
            </div>

            {/* Status & Notes Management */}
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Pipeline Management
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Status</label>
                  <select
                    value={currentStatus}
                    onChange={(e) => setCurrentStatus(e.target.value as StatusType)}
                    className="w-full px-3 py-2 text-sm bg-slate-900 border border-slate-700 rounded-md text-white focus:outline-none focus:border-blue-500"
                  >
                    {VALID_EVALUATION_STATUSES.map((st: string) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Apply Link</label>
                  <a
                    href={opportunity.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-center gap-2 w-full px-3 py-2 text-sm bg-slate-800 hover:bg-slate-700 text-white rounded-md transition"
                  >
                    <span>Open Listing</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Private Notes</label>
                <textarea
                  value={currentNotes}
                  onChange={(e) => setCurrentNotes(e.target.value)}
                  placeholder="Add notes about submission, interview stages, or client follow-ups..."
                  rows={3}
                  className="w-full px-3 py-2 text-sm bg-slate-900 border border-slate-700 rounded-md text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <div className="text-xs text-emerald-400 flex items-center gap-1.5">
                  {saveSuccess && (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Pipeline updated!</span>
                    </>
                  )}
                </div>
                <button
                  onClick={handleSave}
                  disabled={isSaving}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-md bg-blue-600 hover:bg-blue-500 text-white transition disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
