import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { RefreshCw, Shuffle } from 'lucide-react';
import {
  HANDWRITING_STYLES,
  INK_PRESETS,
  PAPER_TEXTURES,
} from '../constants/presets';
import { PaperTextureId, StudioSettings } from '../types';

type SidebarSection = 'style' | 'ink' | 'paper' | 'layout';

interface ControlSidebarProps {
  settings: StudioSettings;
  onChange: (patch: Partial<StudioSettings>) => void;
  onReflowAll: () => void;
  totalPages: number;
}

const TABS: Array<{ id: SidebarSection; label: string }> = [
  { id: 'style', label: 'Style' },
  { id: 'ink', label: 'Ink' },
  { id: 'paper', label: 'Paper' },
  { id: 'layout', label: 'A4 Layout' },
];

export const ControlSidebar: React.FC<ControlSidebarProps> = ({
  settings,
  onChange,
  onReflowAll,
  totalPages,
}) => {
  const [section, setSection] = useState<SidebarSection>('style');

  const updateHeader = (patch: Partial<StudioSettings['header']>) => {
    onChange({ header: { ...settings.header, ...patch } });
  };

  return (
    <aside className="glass-panel rounded-2xl w-full lg:w-[348px] shrink-0 flex flex-col max-h-none lg:max-h-[calc(100vh-104px)] lg:sticky lg:top-20 overflow-hidden">
      {/* Segmented control tabs */}
      <div className="p-3 border-b border-white/[0.07]">
        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-black/30 border border-white/[0.06]">
          {TABS.map((tab) => {
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`relative py-2 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sidebar-tab-bg"
                    transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                    className="absolute inset-0 rounded-lg bg-white/14 border border-white/15"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable active tab body */}
      <div className="flex-1 overflow-y-auto p-4">
        <AnimatePresence mode="wait">
          {section === 'style' && (
            <motion.div
              key="style"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col gap-3"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-200">
                  Handwriting Styles
                </h2>
                <button
                  type="button"
                  onClick={() => onChange({ randomSeed: Math.floor(Math.random() * 9999) })}
                  className="text-xs text-sky-300 hover:text-sky-200 flex items-center gap-1 cursor-pointer"
                >
                  <Shuffle className="w-3 h-3" />
                  Reseed variation
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2">
                {HANDWRITING_STYLES.map((st) => {
                  const selected = settings.styleId === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() =>
                        onChange({
                          styleId: st.id,
                          slantDeg: st.defaultSlant,
                          letterSpacingPx: st.defaultLetterSpacing,
                        })
                      }
                      className={`text-left px-3.5 py-2.5 rounded-xl cursor-pointer transition-all duration-150 border ${
                        selected
                          ? 'bg-white/[0.11] border-sky-300/45 shadow-[0_0_20px_rgba(125,190,255,0.09)]'
                          : 'bg-white/[0.025] border-white/[0.07] hover:bg-white/[0.06] hover:border-white/[0.15]'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-medium text-white">
                          {st.name}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {st.label}
                        </span>
                      </div>
                      <div
                        className="mt-1 text-[21px] leading-snug text-slate-100/95 truncate"
                        style={{ fontFamily: st.fontFamily }}
                      >
                        {st.sampleText}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="pt-3 mt-1 border-t border-white/[0.07] flex flex-col gap-3.5">
                <SliderField
                  label="Natural wobble"
                  value={settings.wobbleAmount}
                  min={0}
                  max={1}
                  step={0.05}
                  display={`${Math.round(settings.wobbleAmount * 100)}%`}
                  onChange={(v) => onChange({ wobbleAmount: v })}
                />
                <SliderField
                  label="Hand slant"
                  value={settings.slantDeg}
                  min={-14}
                  max={10}
                  step={1}
                  display={`${settings.slantDeg}°`}
                  onChange={(v) => onChange({ slantDeg: v })}
                />
                <SliderField
                  label="Letter spacing"
                  value={settings.letterSpacingPx}
                  min={-1}
                  max={4}
                  step={0.1}
                  display={`${settings.letterSpacingPx.toFixed(1)} px`}
                  onChange={(v) => onChange({ letterSpacingPx: v })}
                />
                <SliderField
                  label="Word spacing"
                  value={settings.wordSpacingPx}
                  min={-2}
                  max={12}
                  step={0.5}
                  display={`${settings.wordSpacingPx.toFixed(1)} px`}
                  onChange={(v) => onChange({ wordSpacingPx: v })}
                />
              </div>
            </motion.div>
          )}

          {section === 'ink' && (
            <motion.div
              key="ink"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col gap-4"
            >
              {/* Dual-Ink: Black headings + Blue paragraphs */}
              <div className="pb-3 border-b border-white/[0.07] flex flex-col gap-3">
                <ToggleRow
                  label="Black headings · Blue paragraphs"
                  checked={settings.dualInkMode}
                  onChange={(v) => onChange({ dualInkMode: v })}
                />

                {settings.dualInkMode && (
                  <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                    <span>Heading ink color</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-slate-400 uppercase">
                        {settings.headingInkColor}
                      </span>
                      <input
                        type="color"
                        value={settings.headingInkColor}
                        onChange={(e) => onChange({ headingInkColor: e.target.value })}
                        className="w-7 h-7 rounded-md bg-transparent border border-white/20 cursor-pointer"
                      />
                    </div>
                  </label>
                )}
              </div>

              <div>
                <h2 className="text-xs font-semibold text-slate-200 mb-2.5">
                  {settings.dualInkMode ? 'Paragraph Ink Palette' : 'Pen & Ink Palette'}
                </h2>
                <div className="grid grid-cols-1 gap-2">
                  {INK_PRESETS.map((ink) => {
                    const selected =
                      settings.inkId === ink.id &&
                      settings.inkColor.toLowerCase() === ink.hex.toLowerCase();
                    return (
                      <button
                        key={ink.id}
                        type="button"
                        onClick={() =>
                          onChange({
                            inkId: ink.id,
                            inkColor: ink.hex,
                            inkBleed: ink.bleed,
                            inkOpacity: ink.opacity,
                          })
                        }
                        className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border cursor-pointer transition-all ${
                          selected
                            ? 'bg-white/[0.11] border-sky-300/45'
                            : 'bg-white/[0.025] border-white/[0.07] hover:bg-white/[0.06]'
                        }`}
                      >
                        <span
                          className="w-6 h-6 rounded-full shrink-0 border border-white/25 shadow-inner"
                          style={{ backgroundColor: ink.hex }}
                        />
                        <div className="flex flex-col items-start min-w-0">
                          <span className="text-xs font-medium text-white">
                            {ink.name}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {ink.nibHint}
                          </span>
                        </div>
                        <span className="ml-auto font-mono text-[11px] text-slate-400 uppercase">
                          {ink.hex}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Ink Picker */}
              <div className="pt-3 border-t border-white/[0.07]">
                <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                  <span>Custom ink color</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-slate-400 uppercase">
                      {settings.inkColor}
                    </span>
                    <input
                      type="color"
                      value={settings.inkColor}
                      onChange={(e) =>
                        onChange({ inkId: 'custom', inkColor: e.target.value })
                      }
                      className="w-7 h-7 rounded-md bg-transparent border border-white/20 cursor-pointer"
                    />
                  </div>
                </label>
              </div>

              <div className="pt-3 border-t border-white/[0.07] flex flex-col gap-3.5">
                <SliderField
                  label="Ink saturation / opacity"
                  value={settings.inkOpacity}
                  min={0.55}
                  max={1}
                  step={0.01}
                  display={`${Math.round(settings.inkOpacity * 100)}%`}
                  onChange={(v) => onChange({ inkOpacity: v })}
                />
                <SliderField
                  label="Ink bleed & softness"
                  value={settings.inkBleed}
                  min={0}
                  max={1}
                  step={0.05}
                  display={`${Math.round(settings.inkBleed * 100)}%`}
                  onChange={(v) => onChange({ inkBleed: v })}
                />
                <SliderField
                  label="Pen pressure variance"
                  value={settings.pressureVariation}
                  min={0}
                  max={1}
                  step={0.05}
                  display={`${Math.round(settings.pressureVariation * 100)}%`}
                  onChange={(v) => onChange({ pressureVariation: v })}
                />
              </div>

              <div className="pt-3 border-t border-white/[0.07]">
                <ToggleRow
                  label="Show animated pen nib"
                  checked={settings.showPenCursor}
                  onChange={(v) => onChange({ showPenCursor: v })}
                />
              </div>
            </motion.div>
          )}

          {section === 'paper' && (
            <motion.div
              key="paper"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col gap-4"
            >
              <div>
                <h2 className="text-xs font-semibold text-slate-200 mb-2.5">
                  Paper Texture
                </h2>
                <div className="grid grid-cols-1 gap-2">
                  {PAPER_TEXTURES.map((paper) => {
                    const selected = settings.paperId === paper.id;
                    return (
                      <button
                        key={paper.id}
                        type="button"
                        onClick={() => onChange({ paperId: paper.id as PaperTextureId })}
                        className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border cursor-pointer transition-all ${
                          selected
                            ? 'bg-white/[0.11] border-sky-300/45'
                            : 'bg-white/[0.025] border-white/[0.07] hover:bg-white/[0.06]'
                        }`}
                      >
                        {/* Live mini paper swatch */}
                        {paper.imageUrl ? (
                          <img
                            src={paper.imageUrl}
                            alt={paper.name}
                            referrerPolicy="no-referrer"
                            className="w-9 h-12 rounded-[3px] shrink-0 object-cover border border-white/20 shadow-sm bg-white"
                          />
                        ) : (
                          <div
                            className="w-9 h-12 rounded-[3px] shrink-0 border border-black/15 relative overflow-hidden shadow-sm"
                            style={{ backgroundColor: paper.bgHex }}
                          >
                          {(paper.id === 'ruled' ||
                            paper.id === 'college' ||
                            paper.id === 'exam') && (
                            <div
                              className="absolute inset-0 opacity-80"
                              style={{
                                backgroundImage: `repeating-linear-gradient(to bottom, transparent 0px, transparent 6px, ${paper.lineColor} 7px)`,
                              }}
                            />
                          )}
                          {paper.id === 'grid' && (
                            <div
                              className="absolute inset-0"
                              style={{
                                backgroundImage: `linear-gradient(to right, ${paper.lineColor} 1px, transparent 1px), linear-gradient(to bottom, ${paper.lineColor} 1px, transparent 1px)`,
                                backgroundSize: '6px 6px',
                              }}
                            />
                          )}
                          {paper.id === 'dotted' && (
                            <div
                              className="absolute inset-0"
                              style={{
                                backgroundImage: `radial-gradient(${paper.lineColor} 1px, transparent 1px)`,
                                backgroundSize: '6px 6px',
                              }}
                            />
                          )}
                          {(paper.id === 'ruled' ||
                            paper.id === 'college' ||
                            paper.id === 'exam') && (
                            <div
                              className="absolute top-0 bottom-0 left-2 w-[1px]"
                              style={{ backgroundColor: paper.marginColor }}
                            />
                          )}
                        </div>
                        )}
                        <div className="flex flex-col items-start min-w-0">
                          <span className="text-xs font-medium text-white">
                            {paper.name}
                          </span>
                          <span className="text-[11px] text-slate-400 text-left">
                            {paper.description}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-white/[0.07] flex flex-col gap-3">
                <SliderField
                  label="Paper fiber grain"
                  value={settings.paperGrain}
                  min={0}
                  max={1}
                  step={0.05}
                  display={`${Math.round(settings.paperGrain * 100)}%`}
                  onChange={(v) => onChange({ paperGrain: v })}
                />
                <ToggleRow
                  label="Margin vertical line"
                  checked={settings.showMarginLine}
                  onChange={(v) => onChange({ showMarginLine: v })}
                />
                <ToggleRow
                  label="3-hole binder punches"
                  checked={settings.showBinderHoles}
                  onChange={(v) => onChange({ showBinderHoles: v })}
                />
                <ToggleRow
                  label="Page numbering footer"
                  checked={settings.showPageNumbers}
                  onChange={(v) => onChange({ showPageNumbers: v })}
                />
              </div>
            </motion.div>
          )}

          {section === 'layout' && (
            <motion.div
              key="layout"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col gap-4"
            >
              <div>
                <h2 className="text-xs font-semibold text-slate-200 mb-3">
                  Text Scale & Line Grid
                </h2>
                <div className="flex flex-col gap-3.5">
                  <SliderField
                    label="Font size"
                    value={settings.fontSizePx}
                    min={16}
                    max={38}
                    step={1}
                    display={`${settings.fontSizePx} px`}
                    onChange={(v) => onChange({ fontSizePx: v })}
                  />
                  <SliderField
                    label="Line spacing"
                    value={settings.lineSpacingPx}
                    min={24}
                    max={56}
                    step={1}
                    display={`${settings.lineSpacingPx} px`}
                    onChange={(v) => onChange({ lineSpacingPx: v })}
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-white/[0.07]">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xs font-semibold text-slate-200">
                    A4 Margins (mm)
                  </h2>
                </div>
                <div className="mb-3.5">
                  <ToggleRow
                    label="Show margin line"
                    checked={settings.showMarginLine}
                    onChange={(v) => onChange({ showMarginLine: v })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
                  <SliderField
                    label="Top"
                    value={settings.marginTopMm}
                    min={10}
                    max={45}
                    step={1}
                    display={`${settings.marginTopMm} mm`}
                    onChange={(v) => onChange({ marginTopMm: v })}
                  />
                  <SliderField
                    label="Bottom"
                    value={settings.marginBottomMm}
                    min={10}
                    max={40}
                    step={1}
                    display={`${settings.marginBottomMm} mm`}
                    onChange={(v) => onChange({ marginBottomMm: v })}
                  />
                  <SliderField
                    label="Left"
                    value={settings.marginLeftMm}
                    min={10}
                    max={45}
                    step={1}
                    display={`${settings.marginLeftMm} mm`}
                    onChange={(v) => onChange({ marginLeftMm: v })}
                  />
                  <SliderField
                    label="Right"
                    value={settings.marginRightMm}
                    min={8}
                    max={40}
                    step={1}
                    display={`${settings.marginRightMm} mm`}
                    onChange={(v) => onChange({ marginRightMm: v })}
                  />
                </div>

                <button
                  type="button"
                  onClick={onReflowAll}
                  className="mt-4 w-full py-2.5 px-3 rounded-xl glass-btn text-xs font-medium text-white flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Reflow all {totalPages} pages to A4
                </button>
              </div>

              <div className="pt-3 border-t border-white/[0.07] flex flex-col gap-3">
                <ToggleRow
                  label="Exact numbers & symbols mode"
                  checked={settings.exactVerbatim}
                  onChange={(v) => onChange({ exactVerbatim: v })}
                />
                <ToggleRow
                  label="Record header box"
                  checked={settings.header.enabled}
                  onChange={(v) => updateHeader({ enabled: v })}
                />

                {settings.header.enabled && (
                  <div className="flex flex-col gap-2.5 pt-1">
                    <div className="grid grid-cols-2 gap-2.5">
                      <InputField
                        label="Expt./Prog.No."
                        value={settings.header.exptNo}
                        onChange={(v) => updateHeader({ exptNo: v })}
                      />
                      <InputField
                        label="ROLL No."
                        value={settings.header.rollNo}
                        onChange={(v) => updateHeader({ rollNo: v })}
                      />
                    </div>
                    <InputField
                      label="Record / Experiment Title"
                      value={settings.header.subject}
                      onChange={(v) => updateHeader({ subject: v })}
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <InputField
                        label="Student Name"
                        value={settings.header.studentName}
                        onChange={(v) => updateHeader({ studentName: v })}
                      />
                      <InputField
                        label="DATE"
                        value={settings.header.date}
                        onChange={(v) => updateHeader({ date: v })}
                      />
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </aside>
  );
};

interface SliderFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}

const SliderField: React.FC<SliderFieldProps> = ({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}) => (
  <label className="flex flex-col gap-1.5">
    <div className="flex items-center justify-between text-xs">
      <span className="text-slate-300">{label}</span>
      <span className="font-mono text-[11px] tabular-nums text-slate-400">
        {display}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="studio-slider w-full"
    />
  </label>
);

const ToggleRow: React.FC<{
  label: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="flex items-center justify-between py-1 cursor-pointer group"
  >
    <span className="text-xs text-slate-300 group-hover:text-white transition-colors">
      {label}
    </span>
    <span
      className={`w-9 h-5 rounded-full p-0.5 transition-colors duration-200 flex items-center ${
        checked ? 'bg-sky-400/80 justify-end' : 'bg-white/14 justify-start'
      }`}
    >
      <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
    </span>
  </button>
);

const InputField: React.FC<{
  label: string;
  value: string;
  onChange: (val: string) => void;
}> = ({ label, value, onChange }) => (
  <label className="flex flex-col gap-1">
    <span className="text-[11px] text-slate-400">{label}</span>
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/10 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-300/50 focus:outline-none transition-colors"
    />
  </label>
);
