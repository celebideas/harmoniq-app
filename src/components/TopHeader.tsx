import React from 'react';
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

export const TopHeader: React.FC<Props> = React.memo(({
  activeTab,
  onSelectTab,
  onOpenSongPicker,
  onOpenSettings,
}) => {
  return (
    <header className="lg:hidden sticky top-0 z-40 pt-[env(safe-area-inset-top)] backdrop-blur-md select-none bg-[#121210]/55 text-[#F6F5F1]">
      <div className="max-w-md mx-auto px-4 h-13 flex items-center justify-between gap-2.5">
        {/* LEFT: Minimal Lisphere Brand Mark */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic(10);
            onSelectTab('lounge');
          }}
          className="flex items-center gap-2 cursor-pointer group shrink-0 text-left active:scale-[0.96] transition-transform duration-100 ease-out"
        >
          <span
            className="m3e-tone-transition w-6 h-6 flex items-center justify-center shrink-0"
            style={{ color: 'var(--m3-tonal-primary, #D8EE78)' }}
          >
            <LisphereLogo className="w-6 h-6" />
          </span>
          <span className="text-[16.5px] font-semibold tracking-tight text-[#F6F5F1] leading-none">
            Lisphere
          </span>
        </button>

        {/* RIGHT: Single Consistent Global Song Search Pill + Quick Settings */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(14);
              onOpenSongPicker();
            }}
            className="h-9 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.11] text-white/80 hover:text-white flex items-center gap-1.5 cursor-pointer active:scale-[0.95] transition-[transform,background-color,color] duration-150"
            title="Şarkı ara ve başlat"
            aria-label="Şarkı ara ve başlat"
          >
            <Search className="w-3.5 h-3.5 text-[var(--m3-tonal-primary,#D8EE78)]" strokeWidth={2} />
            <span className="text-xs font-medium">Şarkı ara</span>
          </button>

          {onOpenSettings && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                onOpenSettings();
              }}
              className={`m3e-tone-transition w-9 h-9 rounded-full flex items-center justify-center cursor-pointer active:scale-[0.94] border transition ${
                activeTab === 'profile'
                  ? 'bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.14)] border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.32)] text-[var(--m3-tonal-primary,#D8EE78)]'
                  : 'bg-white/[0.05] hover:bg-white/[0.11] border-white/[0.10] text-white/70 hover:text-white'
              }`}
              title="Ayarlar"
              aria-label="Ayarlar"
            >
              <Settings className="w-4 h-4" strokeWidth={1.85} />
            </button>
          )}
        </div>
      </div>
    </header>
  );
});
