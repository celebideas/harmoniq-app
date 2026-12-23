import React from 'react';
import { Download } from 'lucide-react';
import { UserProfile } from '../types';
import { NavTab } from './BottomNav';
import { ListenHubLogo } from './ListenHubLogo';
import { triggerHaptic } from '../services/themeService';

interface Props {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenInstallModal: () => void;
  userProfile?: UserProfile;
}

export const TopHeader: React.FC<Props> = React.memo(({
  activeTab,
  onSelectTab,
  onOpenInstallModal,
  userProfile,
}) => {
  return (
    <header className="lg:hidden sticky top-0 z-40 pt-[env(safe-area-inset-top)] backdrop-blur-md select-none bg-[#09090B]/40 text-[#F6F5F1]">
      <div className="max-w-md mx-auto px-5 h-14 flex items-center justify-between gap-2">
        {/* LEFT: Minimal Yön 1 ListenHub Brand Mark */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic(10);
            onSelectTab('lounge');
          }}
          className="flex items-center gap-2.5 cursor-pointer group shrink-0 text-left active:scale-[0.96] transition-transform duration-100 ease-out"
        >
          <span
            className="w-6 h-6 flex items-center justify-center shrink-0"
            style={{ color: 'var(--m3-tonal-primary, #F3E2C4)' }}
          >
            <ListenHubLogo className="w-6 h-6" />
          </span>
          <span className="text-[17px] font-semibold tracking-tight text-white leading-none">
            ListenHub
          </span>
        </button>

        {/* RIGHT: Subtle APK Trigger + Clean Circular User Portrait (Matches yon1_mobil_sahne) */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              onOpenInstallModal();
            }}
            className="w-9 h-9 rounded-full bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.10] text-white/70 hover:text-white flex items-center justify-center cursor-pointer active:scale-[0.94] transition-[transform,background-color,color] duration-150"
            title="Mobil Uygulama / APK İndir"
            aria-label="Uygulamayı İndir"
          >
            <Download className="w-4 h-4" strokeWidth={1.85} />
          </button>

          {userProfile && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                onSelectTab('profile');
              }}
              className={`flex items-center justify-center cursor-pointer p-0.5 rounded-full ring-1 active:scale-[0.95] transition-[transform,box-shadow] duration-150 ${
                activeTab === 'profile'
                  ? 'ring-[var(--m3-tonal-primary,#F3E2C4)]'
                  : 'ring-white/20 hover:ring-white/45'
              }`}
              title="Ben"
              aria-label="Profil"
            >
              <div className="w-9 h-9 rounded-full overflow-hidden shrink-0 bg-[#1B1A18]">
                {userProfile.avatarUrl ? (
                  <img
                    src={userProfile.avatarUrl}
                    alt={userProfile.name}
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-white/90 text-[11px] font-semibold">
                    {userProfile.avatarSeed}
                  </div>
                )}
              </div>
            </button>
          )}
        </div>
      </div>
    </header>
  );
});
