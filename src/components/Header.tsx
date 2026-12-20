import React from 'react';
import { motion } from 'framer-motion';
import { AppTab } from '../types';

interface HeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onQuickExportPdf: () => void;
  isExportingPdf: boolean;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'studio', label: 'Handwriting' },
  { id: 'import', label: 'Upload Files' },
  { id: 'video', label: 'AI Video' },
  { id: 'export', label: 'Export' },
];

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onSelectTab,
  onQuickExportPdf,
  isExportingPdf,
}) => {
  return (
    <header className="glass-header sticky top-0 z-40 h-16 px-4 sm:px-8 flex items-center justify-between gap-8 no-print">
      {/* Zone 1: Single-line display wordmark */}
      <button
        type="button"
        onClick={() => onSelectTab('home')}
        className="font-display text-lg font-semibold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
      >
        Inkflow
      </button>

      {/* Zone 2: Clean single-line text nav links with animated underline */}
      <nav
        className="flex items-center gap-5 sm:gap-7 overflow-x-auto no-scrollbar"
        aria-label="Primary"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-200 ${
                isActive ? 'text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
              {isActive && (
                <motion.span
                  layoutId="header-active-underline"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="absolute left-0 right-0 -bottom-[1px] h-[1.5px] bg-gradient-to-r from-sky-300/70 via-white to-sky-300/70 rounded-full"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single high-contrast primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onQuickExportPdf}
          disabled={isExportingPdf}
          className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-950 bg-slate-100 hover:bg-white active:scale-[0.98] disabled:opacity-60 transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer shadow-[0_0_24px_rgba(255,255,255,0.16)]"
        >
          {isExportingPdf ? 'Building PDF…' : 'Export PDF'}
        </button>
      </div>
    </header>
  );
};
