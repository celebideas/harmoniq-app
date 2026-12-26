import React, { useState } from 'react';
import {
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  ArrowRight,
  Compass,
} from 'lucide-react';
import { triggerHaptic } from '../services/themeService';
import { LisphereLogo } from './LisphereLogo';
import { LegalDocumentModal, LegalDocType } from './LegalDocumentModal';

export interface AuthSession {
  userId: string;
  name: string;
  email: string;
  handle: string;
  avatarUrl?: string;
  authProvider: 'email' | 'google' | 'guest';
  isGuest: boolean;
  createdAt: string;
}

interface LocalAccountRecord {
  userId: string;
  name: string;
  email: string;
  handle: string;
  passwordHash: string;
  createdAt: string;
}

export const AUTH_SESSION_KEY = 'lisphere_auth_session';
const LOCAL_ACCOUNTS_KEY = 'lisphere_local_accounts_v1';

export const getStoredAuthSession = (): AuthSession | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (parsed && parsed.userId && parsed.name) {
      return parsed;
    }
  } catch {
    // ignore malformed session
  }
  return null;
};

export const saveAuthSession = (session: AuthSession): void => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore quota errors
  }
};

export const clearAuthSession = (): void => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(AUTH_SESSION_KEY);
  } catch {
    // ignore
  }
};

const hashPassword = async (
  password: string,
  salt: string,
  tag: string = 'lisphere_v1'
): Promise<string> => {
  const input = `${salt.toLowerCase()}::${tag}::${password}`;
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(input);
    const buffer = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Pure JS deterministic fallback hash when crypto.subtle is unavailable
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16)}`;
};

const getLocalAccounts = (): LocalAccountRecord[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const saveLocalAccounts = (accounts: LocalAccountRecord[]): void => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // ignore
  }
};

const buildHandleFromNameOrEmail = (name: string, email: string): string => {
  const source = name.trim() || email.split('@')[0] || 'dinleyici';
  const normalized = source
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]/g, '');
  return `@${normalized || 'dinleyici'}`;
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

interface AuthScreenProps {
  onAuthSuccess: (session: AuthSession, isNewSignup: boolean) => void;
  onGoogleContinue: () => Promise<{
    success?: boolean;
    user?: { name: string; email: string; photoUrl?: string };
    errorMessage?: string;
  }>;
  isGoogleLoading?: boolean;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onAuthSuccess,
  onGoogleContinue,
  isGoogleLoading = false,
}) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeLegalDoc, setActiveLegalDoc] = useState<LegalDocType | null>(null);

  const handleModeSwitch = (nextMode: 'login' | 'signup') => {
    triggerHaptic(12);
    setMode(nextMode);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedName = name.trim();

    if (mode === 'signup') {
      if (!trimmedName || trimmedName.length < 2) {
        setError('Lütfen en az 2 karakterlik bir ad veya rumuz gir.');
        return;
      }
    }

    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
      setError('Lütfen geçerli bir e-posta adresi gir.');
      return;
    }

    if (!password || password.length < 6) {
      setError('Şifren en az 6 karakter uzunluğunda olmalı.');
      return;
    }

    setIsSubmitting(true);
    triggerHaptic(18);

    try {
      const accounts = getLocalAccounts();
      const existing = accounts.find((acc) => acc.email === trimmedEmail);
      const hashed = await hashPassword(password, trimmedEmail);

      if (mode === 'signup') {
        if (existing) {
          setError('Bu e-posta adresiyle kayıtlı bir hesap zaten var. Giriş Yap sekmesini kullanabilirsin.');
          setIsSubmitting(false);
          return;
        }

        const newRecord: LocalAccountRecord = {
          userId: `ls_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          name: trimmedName,
          email: trimmedEmail,
          handle: buildHandleFromNameOrEmail(trimmedName, trimmedEmail),
          passwordHash: hashed,
          createdAt: new Date().toISOString(),
        };

        saveLocalAccounts([newRecord, ...accounts]);

        const session: AuthSession = {
          userId: newRecord.userId,
          name: newRecord.name,
          email: newRecord.email,
          handle: newRecord.handle,
          authProvider: 'email',
          isGuest: false,
          createdAt: newRecord.createdAt,
        };
        saveAuthSession(session);
        onAuthSuccess(session, true);
      } else {
        if (existing && existing.passwordHash !== hashed) {
          const legacyListenHub = await hashPassword(password, trimmedEmail, 'listenhub_v1');
          const legacyHarmoniq = await hashPassword(password, trimmedEmail, 'harmoniq_v1');
          if (existing.passwordHash === legacyListenHub || existing.passwordHash === legacyHarmoniq) {
            existing.passwordHash = hashed;
            saveLocalAccounts(accounts);
          } else {
            setError('Girdiğin şifre bu e-posta hesabıyla eşleşmiyor. Lütfen tekrar dene.');
            setIsSubmitting(false);
            return;
          }
        }

        const resolvedName =
          existing?.name ||
          trimmedEmail
            .split('@')[0]
            .replace(/[._-]+/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase());

        const session: AuthSession = {
          userId: existing?.userId || `ls_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          name: resolvedName,
          email: trimmedEmail,
          handle: existing?.handle || buildHandleFromNameOrEmail(resolvedName, trimmedEmail),
          authProvider: 'email',
          isGuest: false,
          createdAt: existing?.createdAt || new Date().toISOString(),
        };

        if (!existing) {
          saveLocalAccounts([
            {
              userId: session.userId,
              name: session.name,
              email: session.email,
              handle: session.handle,
              passwordHash: hashed,
              createdAt: session.createdAt,
            },
            ...accounts,
          ]);
        }

        saveAuthSession(session);
        onAuthSuccess(session, false);
      }
    } catch {
      setError('İşlem sırasında bir sorun oluştu. Lütfen tekrar dene.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleClick = async () => {
    setError(null);
    triggerHaptic(18);
    try {
      const result = await onGoogleContinue();
      if (result.success && result.user) {
        const previousSession = getStoredAuthSession();
        const wasGuest = Boolean(previousSession?.isGuest);
        const alreadyOnboarded =
          !wasGuest &&
          typeof window !== 'undefined' &&
          localStorage.getItem('lisphere_onboarding_completed') === 'true';
        const session: AuthSession = {
          userId: `google_${result.user.email.toLowerCase()}`,
          name: result.user.name || 'Müzik Kaşifi',
          email: result.user.email,
          handle: buildHandleFromNameOrEmail(result.user.name, result.user.email),
          avatarUrl: result.user.photoUrl,
          authProvider: 'google',
          isGuest: false,
          createdAt: new Date().toISOString(),
        };
        saveAuthSession(session);
        onAuthSuccess(session, !alreadyOnboarded);
      } else if (result.errorMessage) {
        setError(result.errorMessage);
      }
    } catch {
      setError('Google oturumu açılamadı. E-posta veya Misafir moduyla devam edebilirsin.');
    }
  };

  const handleGuestContinue = () => {
    triggerHaptic(15);
    const guestSession: AuthSession = {
      userId: `guest_${Date.now()}`,
      name: 'Misafir Dinleyici',
      email: '',
      handle: '@misafir',
      authProvider: 'guest',
      isGuest: true,
      createdAt: new Date().toISOString(),
    };
    saveAuthSession(guestSession);
    onAuthSuccess(guestSession, false);
  };

  return (
    <div className="keep-dark fixed inset-0 z-[100] min-h-screen w-full overflow-y-auto bg-[#121210] text-[#F6F5F1] flex flex-col items-center px-4 py-6 sm:py-8 sm:px-6 selection:bg-[#D8EE78]/25">
      {/* Olgun Kinetik M3E Signature Citrus-Gold Atmospheric Halo */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 62% 48% at 50% 18%, rgba(216, 238, 120, 0.16) 0%, rgba(168, 194, 120, 0.06) 44%, transparent 74%)',
          }}
        />
        <div className="ls-grain absolute inset-0" />
      </div>

      {/* Main Content Container */}
      <div className="relative z-10 w-full max-w-md space-y-5 my-auto">
        {/* Top Brand & Editorial Value Proposition */}
        <div className="flex flex-col items-center text-center space-y-3.5">
          <div
            className="w-14 h-14 rounded-[20px] ls-vinyl-glass flex items-center justify-center shadow-lg"
            style={{ color: 'var(--m3-tonal-primary, #D8EE78)' }}
          >
            <LisphereLogo className="w-7 h-7" />
          </div>

          <div className="space-y-1.5">
            <h1 className="font-editorial text-3xl sm:text-4xl text-[#F6F5F1]">
              Lisphere
            </h1>
            <p className="text-sm sm:text-[15px] text-[#ABA79E] leading-relaxed max-w-xs mx-auto [text-wrap:balance]">
              Aynı şarkının aynı saniyesinde, gerçekten orada olanlarla.
            </p>
          </div>
        </div>

        {/* M3E Atmospheric Auth Card */}
        <div className="rounded-[28px] ls-hero-stage p-5 sm:p-6 space-y-4">
          {/* Segmented Tab Switcher */}
          <div
            role="tablist"
            aria-label="Hesap işlemleri"
            className="grid grid-cols-2 gap-1 p-1 rounded-full bg-black/35 border border-white/[0.08]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => handleModeSwitch('login')}
              className={`min-h-[40px] rounded-full text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
                mode === 'login'
                  ? 'm3-tonal-cta shadow-sm'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              Giriş Yap
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => handleModeSwitch('signup')}
              className={`min-h-[40px] rounded-full text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
                mode === 'signup'
                  ? 'm3-tonal-cta shadow-sm'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              Kayıt Ol
            </button>
          </div>

          {/* Inline Error Alert */}
          {error && (
            <div
              role="alert"
              className="p-3 rounded-2xl bg-rose-500/12 border border-rose-400/30 text-rose-200 text-xs flex items-start gap-2.5 animate-in fade-in duration-150"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          {/* Email / Password Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="block text-xs font-medium text-white/65">
                  Ad / Rumuz
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.75} />
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Örn: Deniz, Gece Dinleyicisi..."
                    maxLength={32}
                    className="w-full min-h-[46px] pl-10 pr-4 rounded-2xl bg-black/35 border border-white/[0.10] focus:border-white/30 text-sm text-white placeholder:text-white/35 outline-none transition"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-white/65">
                E-posta
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.75} />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="ornek@eposta.com"
                  className="w-full min-h-[46px] pl-10 pr-4 rounded-2xl bg-black/35 border border-white/[0.10] focus:border-white/30 text-sm text-white placeholder:text-white/35 outline-none transition"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-xs font-medium text-white/65">
                Şifre
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.75} />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={mode === 'signup' ? 'En az 6 karakter' : 'Şifreni gir'}
                  className="w-full min-h-[46px] pl-10 pr-12 rounded-2xl bg-black/35 border border-white/[0.10] focus:border-white/30 text-sm text-white placeholder:text-white/35 outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-white/50 hover:text-white transition cursor-pointer"
                  aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" strokeWidth={1.75} /> : <Eye className="w-4 h-4" strokeWidth={1.75} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || isGoogleLoading}
              className="m3-tonal-cta w-full min-h-[48px] mt-1 px-4 rounded-full font-bold text-sm flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-60 cursor-pointer shadow-lg"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{mode === 'signup' ? 'Hesap Oluşturuluyor...' : 'Giriş Yapılıyor...'}</span>
                </>
              ) : (
                <>
                  <span>{mode === 'signup' ? 'Hesap Oluştur' : 'Giriş Yap'}</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={2} />
                </>
              )}
            </button>
          </form>

          {/* Divider */}
          <div className="relative flex items-center justify-center py-0.5">
            <div className="w-full border-t border-white/[0.08]" />
            <span className="px-3 text-xs text-white/45 shrink-0">veya</span>
            <div className="w-full border-t border-white/[0.08]" />
          </div>

          {/* Social & Guest Buttons */}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleGoogleClick}
              disabled={isGoogleLoading || isSubmitting}
              className="w-full min-h-[46px] px-4 rounded-full ls-glass-chip text-white font-semibold text-sm flex items-center justify-center gap-2.5 transition active:scale-[0.98] disabled:opacity-60 cursor-pointer"
            >
              {isGoogleLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Google ile Bağlanıyor...</span>
                </>
              ) : (
                <>
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                  <span className="truncate">Google ile Devam Et</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleGuestContinue}
              disabled={isSubmitting || isGoogleLoading}
              className="w-full min-h-[42px] px-4 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-white/75 hover:text-white font-medium text-xs sm:text-sm flex items-center justify-center gap-2 transition active:scale-[0.98] cursor-pointer"
            >
              <Compass className="w-4 h-4" strokeWidth={1.75} />
              <span>Misafir Olarak Keşfet</span>
            </button>
          </div>
        </div>

        {/* Quiet Footer Note & Legal Links */}
        <div className="space-y-2 px-4 text-center">
          <p className="text-xs text-white/45 leading-relaxed">
            Google veya e-posta girişi; bulut Saniye İzleri, arkadaşlık ve sohbet senkronizasyonu içindir. Hesabını dilediğin zaman Ayarlar üzerinden kalıcı olarak silebilirsin.
          </p>
          <div className="flex items-center justify-center gap-3 text-[11px] text-white/55">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                setActiveLegalDoc('privacy');
              }}
              className="hover:text-[var(--m3-tonal-primary,#D8EE78)] underline underline-offset-2 transition cursor-pointer"
            >
              Gizlilik Politikası
            </button>
            <span className="text-white/25" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                setActiveLegalDoc('terms');
              }}
              className="hover:text-[var(--m3-tonal-primary,#D8EE78)] underline underline-offset-2 transition cursor-pointer"
            >
              Kullanım Koşulları
            </button>
          </div>
        </div>
      </div>

      <LegalDocumentModal
        docType={activeLegalDoc}
        onChangeDocType={setActiveLegalDoc}
        onClose={() => setActiveLegalDoc(null)}
      />
    </div>
  );
};
