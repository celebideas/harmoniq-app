import React, { useState, useEffect } from 'react';
import { Sparkles, MapPin, Music, Check, Headphones, Compass, ArrowRight } from 'lucide-react';
import { requestNativeGpsLocation } from '../services/locationService';

interface OnboardingModalProps {
  isOpen: boolean;
  initialName?: string;
  onComplete: (data: {
    name: string;
    avatarUrl?: string;
    avatarGradient: string;
    avatarSeed: string;
    genres: string[];
    city: string;
  }) => void;
  onSkipAsGuest: () => void;
}

const PRESET_AVATARS = [
  {
    id: 'av_1',
    name: 'Neon Gece',
    gradient: 'from-purple-600 via-fuchsia-600 to-pink-500',
    seed: 'NG',
    url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80',
  },
  {
    id: 'av_2',
    name: 'Zümrüt Yankı',
    gradient: 'from-emerald-500 via-teal-600 to-cyan-600',
    seed: 'ZY',
    url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&auto=format&fit=crop&q=80',
  },
  {
    id: 'av_3',
    name: 'Kadife Akşam',
    gradient: 'from-zinc-700 via-zinc-800 to-zinc-900',
    seed: 'KA',
    url: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=200&auto=format&fit=crop&q=80',
  },
  {
    id: 'av_4',
    name: 'Derin Synth',
    gradient: 'from-blue-600 via-indigo-600 to-purple-800',
    seed: 'DS',
    url: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=200&auto=format&fit=crop&q=80',
  },
  {
    id: 'av_5',
    name: 'Plak Dokusu',
    gradient: 'from-rose-600 via-pink-600 to-purple-600',
    seed: 'PD',
    url: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=200&auto=format&fit=crop&q=80',
  },
];

const PRESET_GENRES = [
  'Türkçe Rock',
  'Türkçe Pop',
  'Alternatif & Indie',
  'Synthwave & Elektronik',
  'Anadolu Rock',
  'Akustik & Lo-Fi',
  'Hip-Hop & Rap',
];

const QUICK_CITIES = ['İstanbul', 'İzmir', 'Ankara', 'Antalya', 'Eskişehir'];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  isOpen,
  initialName,
  onComplete,
  onSkipAsGuest,
}) => {
  const [name, setName] = useState(initialName || 'Müzik Kaşifi');
  const [selectedAvatarId, setSelectedAvatarId] = useState(PRESET_AVATARS[0].id);
  const [selectedGenres, setSelectedGenres] = useState<string[]>([
    'Türkçe Rock',
    'Alternatif & Indie',
  ]);
  const [city, setCity] = useState('İstanbul, Kadıköy');
  const [isDetectingGps, setIsDetectingGps] = useState(false);

  useEffect(() => {
    if (isOpen && initialName && initialName.trim()) {
      setName(initialName.trim());
    }
  }, [isOpen, initialName]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSkipAsGuest();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onSkipAsGuest]);

  if (!isOpen) return null;

  const toggleGenre = (genre: string) => {
    setSelectedGenres((prev) => {
      if (prev.includes(genre)) {
        return prev.filter((g) => g !== genre);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), genre];
      }
      return [...prev, genre];
    });
  };

  const handleGpsDetect = async () => {
    setIsDetectingGps(true);
    try {
      const res = await requestNativeGpsLocation();
      if (res.location && res.location.fullLocation) {
        setCity(res.location.fullLocation);
      }
    } catch {
      // ignore
    } finally {
      setIsDetectingGps(false);
    }
  };

  const handleFinish = () => {
    const chosenAvatar = PRESET_AVATARS.find((a) => a.id === selectedAvatarId) || PRESET_AVATARS[0];
    const cleanName = name.trim() || 'Müzik Kaşifi';
    const seed = cleanName
      .split(' ')
      .map((s) => s[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) || 'MK';

    onComplete({
      name: cleanName,
      avatarUrl: chosenAvatar.url,
      avatarGradient: chosenAvatar.gradient,
      avatarSeed: seed,
      genres: selectedGenres.length > 0 ? selectedGenres : ['Alternatif & Indie'],
      city: city.trim() || 'İstanbul, Kadıköy',
    });
  };

  const activeAvatarObj = PRESET_AVATARS.find((a) => a.id === selectedAvatarId) || PRESET_AVATARS[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Frekans Kimliğini Oluştur"
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md ls-modal-enter text-[#F6F5F1]"
    >
      <div className="relative w-full max-w-lg ls-vinyl-glass rounded-[28px] p-5 sm:p-7 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto no-scrollbar">
        {/* Top Header & Guest Pass */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5">
            <div className="m3e-tone-transition inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.14)] border border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.30)] text-[var(--m3-tonal-primary,#D8EE78)] text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Hoş Geldin · Hızlı Frekans Kurulumu</span>
            </div>
            <h2 className="font-editorial text-xl sm:text-2xl text-[#F6F5F1] tracking-tight">
              Frekans Kimliğini Oluştur
            </h2>
            <p className="text-xs text-[#ABA79E]">
              Şarkıların aynı saniyesinde buluşacağın dinleyicilere kendini tanıt.
            </p>
          </div>

          <button
            type="button"
            onClick={onSkipAsGuest}
            className="text-xs text-[#ABA79E] hover:text-white px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] transition border border-white/[0.10] shrink-0 cursor-pointer font-medium"
          >
            Misafir Olarak Geç
          </button>
        </div>

        {/* ADIM 1: Rumuz ve Avatar Seçimi */}
        <div className="space-y-3 p-4 rounded-[22px] bg-[#1E1D1A]/85 border border-white/[0.08]">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#F6F5F1] flex items-center gap-1.5">
              <Headphones className="m3e-tone-transition w-3.5 h-3.5 text-[var(--m3-tonal-primary,#D8EE78)]" />
              1. Rumuzun ve Avatarın
            </span>
            <span className="text-xs text-[#ABA79E] tabular-nums">Adım 1/3</span>
          </div>

          <div className="flex items-center gap-3">
            <div className="m3e-tone-transition relative w-13 h-13 rounded-[18px] overflow-hidden shrink-0 border-2 border-[var(--m3-tonal-primary,#D8EE78)] shadow-md">
              <img
                src={activeAvatarObj.url}
                alt={activeAvatarObj.name}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex-1 min-w-0">
              <label className="text-[11px] uppercase font-semibold text-[#ABA79E] tracking-wider">
                Görünecek Adın / Rumuzun
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Örn: Gece Yolcusu, Melodi Sever"
                maxLength={24}
                className="w-full mt-1 px-3.5 py-2 rounded-xl bg-[#121210]/70 border border-white/[0.10] text-[#F6F5F1] placeholder:text-[#ABA79E]/60 text-sm focus:outline-none focus:border-[var(--m3-tonal-primary,#D8EE78)] transition"
              />
            </div>
          </div>

          {/* 5 Hazır Avatar Seçici */}
          <div className="space-y-1.5 pt-1">
            <span className="text-xs text-[#ABA79E] font-medium">Hazır Avatarlardan Seç:</span>
            <div className="grid grid-cols-5 gap-2">
              {PRESET_AVATARS.map((av) => {
                const isSelected = selectedAvatarId === av.id;
                return (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => setSelectedAvatarId(av.id)}
                    className={`m3e-tone-transition relative aspect-square rounded-[16px] overflow-hidden border-2 transition cursor-pointer group ${
                      isSelected
                        ? 'border-[var(--m3-tonal-primary,#D8EE78)] ring-2 ring-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.35)] scale-105'
                        : 'border-white/[0.10] hover:border-white/30 opacity-80 hover:opacity-100'
                    }`}
                  >
                    <img src={av.url} alt={av.name} className="w-full h-full object-cover" />
                    {isSelected && (
                      <div className="absolute inset-0 bg-[#121210]/45 flex items-center justify-center">
                        <span className="w-6 h-6 rounded-full bg-[var(--m3-tonal-primary,#D8EE78)] text-[#161B06] flex items-center justify-center shadow">
                          <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ADIM 2: Müzik Türleri Seçimi (En fazla 3) */}
        <div className="space-y-2.5 p-4 rounded-[22px] bg-[#1E1D1A]/85 border border-white/[0.08]">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#F6F5F1] flex items-center gap-1.5">
              <Music className="m3e-tone-transition w-3.5 h-3.5 text-[var(--m3-tonal-primary,#D8EE78)]" />
              2. En Çok Dinlediğin Türler ({selectedGenres.length}/3)
            </span>
            <span className="text-xs text-[#ABA79E] tabular-nums">Adım 2/3</span>
          </div>

          <div className="flex flex-wrap gap-2">
            {PRESET_GENRES.map((g) => {
              const isSelected = selectedGenres.includes(g);
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => toggleGenre(g)}
                  className={`m3e-tone-transition text-xs px-3 py-1.5 rounded-full border cursor-pointer flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.16)] border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.45)] text-[var(--m3-tonal-primary,#D8EE78)] font-semibold shadow-sm'
                      : 'bg-white/[0.04] border-white/[0.09] text-[#ABA79E] hover:text-white hover:border-white/25'
                  }`}
                >
                  {isSelected && <Check className="w-3 h-3" strokeWidth={2.25} />}
                  <span>{g}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ADIM 3: Şehir ve Konum Seçimi */}
        <div className="space-y-2.5 p-4 rounded-[22px] bg-[#1E1D1A]/85 border border-white/[0.08]">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#F6F5F1] flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#22C55E]" />
              3. Müzik Frekansı Şehrin
            </span>
            <button
              type="button"
              onClick={handleGpsDetect}
              disabled={isDetectingGps}
              className="m3e-tone-transition text-xs text-[var(--m3-tonal-primary,#D8EE78)] hover:opacity-85 font-semibold flex items-center gap-1 cursor-pointer transition disabled:opacity-50"
            >
              <Compass className={`w-3 h-3 ${isDetectingGps ? 'animate-spin' : ''}`} />
              <span>{isDetectingGps ? 'Bulunuyor...' : 'GPS ile Bul'}</span>
            </button>
          </div>

          <input
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="Örn: İstanbul, Kadıköy veya İzmir"
            className="w-full px-3.5 py-2 rounded-xl bg-[#121210]/70 border border-white/[0.10] text-[#F6F5F1] placeholder:text-[#ABA79E]/60 text-sm focus:outline-none focus:border-[var(--m3-tonal-primary,#D8EE78)] transition"
          />

          <div className="flex flex-wrap gap-1.5 pt-1">
            {QUICK_CITIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCity(`${c}, Merkez`)}
                className={`m3e-tone-transition text-xs px-3 py-1 rounded-full border cursor-pointer ${
                  city.includes(c)
                    ? 'bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.16)] border-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.45)] text-[var(--m3-tonal-primary,#D8EE78)] font-semibold'
                    : 'bg-white/[0.04] border-white/[0.09] text-[#ABA79E] hover:text-white'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        {/* M3E TONAL CTA BUTONU */}
        <button
          type="button"
          onClick={handleFinish}
          className="m3-tonal-cta w-full py-3.5 rounded-full font-bold text-sm tracking-wide shadow-[0_12px_32px_rgba(var(--m3-tonal-primary-rgb,216,238,120),0.26)] active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2"
        >
          <span>Frekansa Bağlan</span>
          <ArrowRight className="w-4 h-4" strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
};
