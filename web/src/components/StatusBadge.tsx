import React from 'react';

export type StatusType =
  | 'DISCOVERED'
  | 'ALERTED'
  | 'APPLIED'
  | 'INTERVIEWING'
  | 'WON'
  | 'CLOSED'
  | 'HELD';

interface StatusBadgeProps {
  status?: StatusType | string | null;
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, className = '' }) => {
  const norm = (status || 'DISCOVERED').toUpperCase();

  const getStyle = () => {
    switch (norm) {
      case 'WON':
        return 'bg-emerald-950/80 text-emerald-400 border-emerald-800/80';
      case 'INTERVIEWING':
        return 'bg-indigo-950/80 text-indigo-400 border-indigo-800/80';
      case 'APPLIED':
        return 'bg-purple-950/80 text-purple-400 border-purple-800/80';
      case 'ALERTED':
        return 'bg-amber-950/80 text-amber-400 border-amber-800/80';
      case 'CLOSED':
        return 'bg-slate-900/80 text-slate-400 border-slate-700/80';
      case 'HELD':
        return 'bg-rose-950/80 text-rose-400 border-rose-800/80';
      case 'DISCOVERED':
      default:
        return 'bg-blue-950/80 text-blue-400 border-blue-800/80';
    }
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border font-mono tracking-tight ${getStyle()} ${className}`}
    >
      {norm}
    </span>
  );
};
