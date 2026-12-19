import React from 'react';

/**
 * Ambient obsidian dark backdrop with refined, softly drifting light orbs
 * and subtle glass vignette depth (compositor-only animations).
 */
export const AmbientBackdrop: React.FC = () => {
  return (
    <div
      className="fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none no-print"
      aria-hidden="true"
    >
      {/* Base obsidian radial canvas */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 80% 60% at 50% 0%, #101626 0%, #090b12 46%, #05060a 100%)',
        }}
      />

      {/* Ambient orb 1 — deep cool sapphire light upper-left */}
      <div
        className="ambient-orb-a absolute -top-44 -left-32 w-[680px] h-[680px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(58, 114, 214, 0.24) 0%, rgba(36, 68, 140, 0.08) 45%, transparent 72%)',
          filter: 'blur(72px)',
        }}
      />

      {/* Ambient orb 2 — pale moonlight ice glow right */}
      <div
        className="ambient-orb-b absolute top-1/4 -right-48 w-[640px] h-[640px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(132, 174, 232, 0.16) 0%, rgba(72, 108, 168, 0.06) 50%, transparent 75%)',
          filter: 'blur(82px)',
        }}
      />

      {/* Ambient orb 3 — delicate warm desk lamp undertone bottom-center */}
      <div
        className="ambient-orb-c absolute -bottom-56 left-1/3 w-[720px] h-[520px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(196, 160, 112, 0.11) 0%, rgba(120, 96, 68, 0.04) 50%, transparent 74%)',
          filter: 'blur(90px)',
        }}
      />

      {/* Ultra-subtle dot architectural grid to give glass blur visual texture */}
      <div
        className="absolute inset-0 opacity-[0.045]"
        style={{
          backgroundImage:
            'radial-gradient(rgba(255,255,255,0.6) 0.75px, transparent 0.75px)',
          backgroundSize: '28px 28px',
        }}
      />

      {/* Soft top edge light refraction line */}
      <div
        className="absolute top-0 inset-x-0 h-px"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.14) 30%, rgba(180,210,255,0.22) 50%, rgba(255,255,255,0.14) 70%, transparent 100%)',
        }}
      />
    </div>
  );
};
