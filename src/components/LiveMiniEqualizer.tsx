import React from 'react';

interface Props {
  className?: string;
  label?: string;
  tone?: 'emerald' | 'white';
}

/**
 * Signature 3-bar calm acoustic micro-equalizer (10px tall) for live listeners and active rooms.
 */
export const LiveMiniEqualizer: React.FC<Props> = ({
  className = '',
  label = 'Canlı dinliyor',
  tone = 'emerald',
}) => {
  const barBg = tone === 'white' ? 'bg-white' : 'bg-[#22C55E]';
  return (
    <span
      className={`inline-flex items-end gap-[2px] h-[11px] shrink-0 ${className}`}
      aria-label={label}
      title={label}
    >
      <span
        className={`w-[2px] h-[11px] rounded-full ${barBg} animate-eq-bar`}
        style={{ animationDelay: '0ms' }}
      />
      <span
        className={`w-[2px] h-[11px] rounded-full ${barBg} animate-eq-bar`}
        style={{ animationDelay: '280ms' }}
      />
      <span
        className={`w-[2px] h-[11px] rounded-full ${barBg} animate-eq-bar`}
        style={{ animationDelay: '560ms' }}
      />
    </span>
  );
};
