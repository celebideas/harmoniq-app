import React, { useEffect, useState } from 'react';
import { Search, Settings } from 'lucide-react';
import { NavTab } from './BottomNav';
import { LisphereLogo } from './LisphereLogo';
import { triggerHaptic } from '../services/themeService';

interface Props {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenSongPicker: () => void;
  onOpenSettings?: () => void;
}

function formatStudioClock(): string {
  const now = new Date();
  const h = now.getHours().toString().padStart(2, '0');
  const m = now.getMinutes().toString().padStart(2, '0');
  return `${h}:${m}`;
}

export const TopHeader: React.FC<Props> = React.memo(({
  activeTab,
  onSelectTab,
  onOpenSongPicker,
  onOpenSettings,
}) => {
  const [liveClock, setLiveClock] = useState<string>(formatStudioClock);

  useEffect(() => {
    const id = window.setInterval(() => {
      setLiveClock(formatStudioClock());
    }, 15000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <header className="lg:hidden sticky top-0 z-40 pt-[env(safe-area-inset-top)] backdrop-blur-xl select-none bg-[#08080A]/65 text-white">
      <div className="max-w-md mx-auto px-4 h-14 flex items-center justify-between gap-2">
        {/* LEFT: Crisp Pure-White Lisphere Wordmark */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic(10);
            onSelectTab('rooms');
          }}
          className="flex items-center gap-2 cursor-pointer group shrink-0 text-left active:scale-[0.96] transition-transform duration-100 ease-out"
        >
          <span className="w-6 h-6 flex items-center justify-center shrink-0 text-white">
            <LisphereLogo className="w-5 h-5" />
          </span>
          <span className="text-[18px] font-bold tracking-[-0.03em] text-white leading-none">
            Lisphere
          </span>
        </button>

        {/* CENTER: Live Monospace Studio Clock */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic(10);
            onSelectTab('rooms');
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.045] hover:bg-white/[0.08] text-[11px] font-mono font-medium text-white/80 tracking-tight transition cursor-pointer"
          title="Canlı frekans saati"
          aria-label={`Canlı saat ${liveClock}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]" />
          <span>{liveClock}</span>
        </button>

        {/* RIGHT: Borderless Glass Circular Search + Settings */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(14);
              onOpenSongPicker();
            }}
            className="w-9 h-9 rounded-full bg-white/[0.065] hover:bg-white/[0.13] text-white/85 hover:text-white flex items-center justify-center cursor-pointer active:scale-[0.94] transition"
            title="Şarkı ara ve başlat"
            aria-label="Şarkı ara ve başlat"
          >
            <Search className="w-[17px] h-[17px]" strokeWidth={1.9} />
          </button>

          {onOpenSettings && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                onOpenSettings();
              }}
              className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer active:scale-[0.94] transition ${
                activeTab === 'profile'
                  ? 'bg-white text-[#08080A]'
                  : 'bg-white/[0.065] hover:bg-white/[0.13] text-white/80 hover:text-white'
              }`}
              title="Ayarlar"
              aria-label="Ayarlar"
            >
              <Settings className="w-[17px] h-[17px]" strokeWidth={1.85} />
            </button>
          )}
        </div>
      </div>
    </header>
  );
});
