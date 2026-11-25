'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, Table2, User, Download, Sparkles } from 'lucide-react';

export const Navbar: React.FC = () => {
  const pathname = usePathname();

  const navItems = [
    { href: '/', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/excel', label: 'Excel Data Grid', icon: Table2 },
    { href: '/profile', label: 'Candidate Profile', icon: User },
  ];

  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-800 bg-[#090d16]/90 backdrop-blur">
      <div className="flex h-16 items-center px-6 gap-6">
        <Link href="/" className="flex items-center gap-2.5 font-bold text-lg text-white tracking-tight">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-600 text-white shadow-lg shadow-blue-500/30">
            <Sparkles className="w-4 h-4" />
          </div>
          <span>Gig<span className="text-blue-500">Pulse</span></span>
        </Link>

        <nav className="flex items-center gap-1 text-sm font-medium">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-md transition-colors ${
                  isActive
                    ? 'bg-slate-800/80 text-white font-semibold'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/40'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-3">
          <a
            href="/api/export/excel"
            download
            className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md bg-emerald-600/90 text-white hover:bg-emerald-600 transition shadow-sm hover:shadow-emerald-500/20"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </a>
        </div>
      </div>
    </header>
  );
};
