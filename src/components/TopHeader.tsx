import React from 'react';
import { Download, Search } from 'lucide-react';
import { Song, PrivacyMode, UserProfile } from '../types';
import { NavTab } from './BottomNav';
import { ListenHubLogo } from './ListenHubLogo';
import { triggerHaptic } from '../services/themeService';

interface Props {
  currentSong: Song | null;
  onOpenSongPicker: () => void;
  onOpenNowPlaying?: () => void;
  isPlaying?: boolean;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  privacyMode?: PrivacyMode;
  onChangePrivacyMode?: (mode: PrivacyMode) => void;
  onOpenInstallModal: () => void;
  userProfile?: UserProfile;
  themeMode?: 'dark' | 'light';
  onToggleTheme?: () => void;
  liveListenersCount?: number;
}

export const TopHeader: React.FC<Props> = React.memo(({
  onOpenSongPicker,
  onSelectTab,
  onOpenInstallModal,
  liveListenersCount = 16,
}) => {
  return (
    <header className="lg:hidden sticky top-0 z-40 pt-[env(safe-area-inset-top)] backdrop-blur-xl select-none bg-[#0B0C0F]/68 border-b border-white/[0.06] text-[#F6F6F8]">
      <div className="max-w-xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
        {/* LEFT: Yön 3 Editorial ListenHub Emblem + Wordmark */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic(10);
            onSelectTab('lounge');
          }}
          className="flex items-center gap-2.5 cursor-pointer group shrink-0 text-left active:scale-[0.96] transition-transform duration-100 ease-out"
        >
          <span
            className="w-7 h-7 flex items-center justify-center shrink-0"
            style={{ color: 'var(--m3-tonal-primary, #F3C48A)' }}
          >
            <ListenHubLogo className="w-6 h-6" />
          </span>
          <span className="m3-display-title text-[18px] tracking-tight text-white leading-none">
            ListenHub
          </span>
        </button>

        {/* RIGHT: Live Count Pill + Search Button + APK Download Button */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full lh-glass-chip text-xs font-semibold text-white/95 tabular-nums">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" />
            <span>{liveListenersCount} canlı</span>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(12);
              onOpenSongPicker();
            }}
            className="w-9 h-9 rounded-full hover:bg-white/[0.10] text-white/85 hover:text-white flex items-center justify-center cursor-pointer active:scale-[0.94] transition"
            title="Şarkı veya sanatçı ara"
            aria-label="Şarkı ara"
          >
            <Search className="w-[18px] h-[18px]" strokeWidth={1.9} />
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              onOpenInstallModal();
            }}
            className="w-8 h-8 rounded-full lh-glass-chip text-white/80 hover:text-white flex items-center justify-center cursor-pointer active:scale-[0.94] transition"
            title="Mobil Uygulama / APK İndir"
            aria-label="Uygulamayı İndir"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.9} />
          </button>
        </div>
      </div>
    </header>
  );
});
