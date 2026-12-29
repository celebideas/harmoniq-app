import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  Smartphone,
  Download,
  Share2,
  PlusSquare,
  CheckCircle2,
  X,
  Copy,
  QrCode,
} from 'lucide-react';
import { LisphereLogo } from './LisphereLogo';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  deferredPrompt: any;
  onInstallSuccess: () => void;
  onCheckForUpdates?: () => Promise<boolean>;
  isCheckingUpdates?: boolean;
}

export const InstallAppModal: React.FC<Props> = ({
  isOpen,
  onClose,
  deferredPrompt,
  onInstallSuccess,
}) => {
  const [copied, setCopied] = useState(false);
  const [activeOsTab, setActiveOsTab] = useState<'android' | 'ios'>('android');
  const [isStandalone, setIsStandalone] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  // Public Production App URL (automatically uses https://lisphere.app once custom domain is attached)
  const PUBLIC_APP_URL = 'https://harmoniq-app-fawn.vercel.app/';

  // Use current HTTPS origin when live, otherwise fall back to production URL
  const cleanPublicUrl =
    typeof window !== 'undefined' &&
    window.location.href &&
    /^https:\/\//.test(window.location.href) &&
    !window.location.href.includes('ais-dev-')
      ? window.location.href.split('#')[0]
      : PUBLIC_APP_URL;

  const [customUrl, setCustomUrl] = useState<string>('');
  const [useCustomUrl, setUseCustomUrl] = useState<boolean>(false);

  // Active URL to scan or copy
  const activeUrl = useCustomUrl && customUrl.trim() ? customUrl.trim() : cleanPublicUrl;

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const ua = navigator.userAgent || '';
    if (/iPad|iPhone|iPod/.test(ua)) {
      setActiveOsTab('ios');
    } else {
      setActiveOsTab('android');
    }

    const isStandaloneMode =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;
    setIsStandalone(isStandaloneMode);

    QRCode.toDataURL(activeUrl, {
      width: 260,
      margin: 2,
      color: {
        dark: '#08080A',
        light: '#FFFDF8',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => setQrDataUrl(url))
      .catch((err) => console.error('Failed to generate QR code:', err));
  }, [isOpen, activeUrl]);

  if (!isOpen) return null;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(activeUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });
  };

  const handleDirectInstall = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const choiceResult = await deferredPrompt.userChoice;
      if (choiceResult.outcome === 'accepted') {
        onInstallSuccess();
        onClose();
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Lisphere Mobil Kurulum"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xl ls-modal-enter"
    >
      <div className="relative w-full max-w-lg ls-vinyl-glass rounded-[28px] p-6 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto no-scrollbar text-[#FFFFFF]">
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Kapat"
          className="absolute top-5 right-5 w-9 h-9 rounded-full bg-white/[0.05] text-[#9898A3] hover:text-white hover:bg-white/[0.10] flex items-center justify-center transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3.5 pr-10">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.07] text-[#FFFFFF] flex items-center justify-center shadow-lg shrink-0">
            <LisphereLogo className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-editorial text-[#FFFFFF] tracking-tight flex items-center gap-2 flex-wrap">
              <span>Telefona Yükle</span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/[0.07] text-white/80 text-[10px] font-mono uppercase tracking-wider">
                Mobil Uygulama
              </span>
            </h3>
            <p className="text-xs text-[#9898A3] mt-0.5">
              Lisphere'i telefonunda tam ekran, reklamsız ve bağımsız uygulama olarak kullan.
            </p>
          </div>
        </div>

        {/* Status: Standalone Mode */}
        {isStandalone ? (
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-400/20 flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="text-xs">
              <span className="font-semibold text-white block">
                Lisphere Zaten Ana Ekranında
              </span>
              <span className="text-white/65">
                Şu anda bağımsız mobil modda çalışıyorsun. Kesintisiz müzik ve frekans odaları hazır.
              </span>
            </div>
          </div>
        ) : (
          deferredPrompt && (
            <button
              type="button"
              onClick={handleDirectInstall}
              className="m3-tonal-cta w-full py-3.5 px-4 rounded-full font-semibold text-sm flex items-center justify-center gap-2 shadow-lg transition active:scale-[0.98] cursor-pointer group"
            >
              <Download className="w-4 h-4 stroke-[2.2] group-hover:translate-y-0.5 transition-transform" />
              <span>Tek Tıkla Telefona Kur</span>
            </button>
          )
        )}

        {/* Scannable QR Code & Direct Link Zone */}
        <div className="p-4 rounded-2xl bg-white/[0.035] space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-white font-semibold flex items-center gap-1.5">
              <QrCode className="w-4 h-4 text-white/85" />
              <span>Kamera ile Tara & Başlat</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>Canlı QR</span>
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-4 bg-black/30 p-3.5 rounded-2xl">
            <div className="p-2 bg-[#FFFDF8] rounded-2xl shadow-xl shrink-0 flex items-center justify-center">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Lisphere Uygulaması QR Kodu"
                  className="w-36 h-36 object-contain"
                />
              ) : (
                <div className="w-36 h-36 flex items-center justify-center text-neutral-500 text-xs">
                  QR Hazırlanıyor...
                </div>
              )}
            </div>

            <div className="flex-1 space-y-2.5 text-center sm:text-left w-full">
              <p className="text-xs text-[#9898A3] leading-relaxed">
                Telefonunun <strong className="text-white">kamerasını</strong> bu QR koda tut veya bağlantıyı doğrudan kopyala:
              </p>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="m3-tonal-cta w-full py-2.5 px-3 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition active:scale-[0.98] cursor-pointer shadow"
                >
                  {copied ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Bağlantı Kopyalandı</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Uygulama Linkini Kopyala</span>
                    </>
                  )}
                </button>

                <div className="px-3 py-2 rounded-full bg-black/40 border border-white/[0.06] text-[11px] font-mono tabular-nums text-white/60 truncate max-w-full text-left">
                  {activeUrl}
                </div>

                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={() => setUseCustomUrl(!useCustomUrl)}
                    className="text-[11px] text-[#9898A3] hover:text-[#FFFFFF] underline underline-offset-2 transition cursor-pointer"
                  >
                    {useCustomUrl
                      ? 'Varsayılan Linke Dön'
                      : 'Farklı bir alan adı veya paylaşım linki kullan (QR Değiştir)'}
                  </button>

                  {useCustomUrl && (
                    <div className="mt-2 space-y-1.5">
                      <input
                        type="url"
                        placeholder="Örn: https://lisphere.app"
                        value={customUrl}
                        onChange={(e) => setCustomUrl(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-full bg-white/[0.06] border border-transparent focus:border-white/25 text-xs text-white placeholder-[#9898A3] focus:outline-none transition"
                      />
                      <span className="text-[11px] text-[#9898A3] block text-left">
                        Yapıştırdığın linke göre QR kod anında yeniden üretilir.
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* OS Platform Installation Steps */}
        <div className="space-y-3">
          <div className="flex rounded-full bg-white/[0.04] p-1">
            <button
              type="button"
              onClick={() => setActiveOsTab('android')}
              className={`flex-1 py-2 text-xs font-semibold rounded-full transition cursor-pointer flex items-center justify-center gap-1.5 ${
                activeOsTab === 'android'
                  ? 'm3-tonal-cta shadow-sm'
                  : 'text-[#9898A3] hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Android (APK / Chrome)</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveOsTab('ios')}
              className={`flex-1 py-2 text-xs font-semibold rounded-full transition cursor-pointer ${
                activeOsTab === 'ios'
                  ? 'm3-tonal-cta shadow-sm'
                  : 'text-[#9898A3] hover:text-white'
              }`}
            >
              iPhone / iPad (Safari)
            </button>
          </div>

          {activeOsTab === 'android' && (
            <div className="p-4 rounded-2xl bg-white/[0.035] space-y-3 text-xs">
              <span className="text-white font-semibold block">
                Android'de 2 Adımda Ana Ekrana Ekleme:
              </span>
              <ol className="space-y-2.5 text-[#9898A3]">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-white text-[#08080A] font-mono font-bold flex items-center justify-center shrink-0 text-[11px]">
                    1
                  </span>
                  <span>
                    Chrome veya tarayıcının sağ üstündeki{' '}
                    <strong className="text-white">üç nokta (⋮)</strong> menüsüne dokun.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-white text-[#08080A] font-mono font-bold flex items-center justify-center shrink-0 text-[11px]">
                    2
                  </span>
                  <span>
                    Açılan listeden{' '}
                    <strong className="text-white">"Uygulamayı Yükle"</strong> veya{' '}
                    <strong className="text-white">"Ana Ekrana Ekle"</strong> seçeneğine dokun.
                  </span>
                </li>
              </ol>
              <div className="pt-2.5 border-t border-white/[0.06] text-[#9898A3] leading-relaxed">
                <span className="text-white font-semibold block mb-1">
                  Doğrudan Android APK Kurulumu:
                </span>
                İmzalı{' '}
                <code className="font-mono text-white bg-white/[0.08] px-1.5 py-0.5 rounded">
                  Lisphere-v2.3.0.apk
                </code>{' '}
                dosyasını kurduğunda Spotify, YouTube Music, Apple Music ve Deezer dinlemelerini arka planda otomatik yakalamak için Android <strong className="text-white">Ayarlar → Bildirim Erişimi</strong> menüsünden <em>Lisphere Canlı Müzik Algılama</em> iznini açabilirsin.
              </div>
            </div>
          )}

          {activeOsTab === 'ios' && (
            <div className="p-4 rounded-2xl bg-white/[0.035] space-y-3 text-xs">
              <span className="text-white font-semibold block">
                iOS Safari'de 2 Adımda Ana Ekrana Ekleme:
              </span>
              <ol className="space-y-2.5 text-[#9898A3]">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-white text-[#08080A] font-mono font-bold flex items-center justify-center shrink-0 text-[11px]">
                    1
                  </span>
                  <span className="flex items-center gap-1.5 flex-wrap">
                    <span>Safari'nin alt menüsündeki</span>
                    <strong className="text-white flex items-center gap-1">
                      <Share2 className="w-3.5 h-3.5 text-white inline" />
                      Paylaş
                    </strong>
                    <span>butonuna dokun.</span>
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-white text-[#08080A] font-mono font-bold flex items-center justify-center shrink-0 text-[11px]">
                    2
                  </span>
                  <span className="flex items-center gap-1.5 flex-wrap">
                    <span>Açılan menüde aşağı kaydırıp</span>
                    <strong className="text-white flex items-center gap-1">
                      <PlusSquare className="w-3.5 h-3.5 text-white inline" />
                      Ana Ekrana Ekle
                    </strong>
                    <span>seçeneğini seç.</span>
                  </span>
                </li>
              </ol>
            </div>
          )}
        </div>

        {/* Dismiss Button */}
        <div className="pt-1">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white/85 hover:text-white font-semibold text-xs transition cursor-pointer"
          >
            Anladım, Uygulamaya Devam Et
          </button>
        </div>
      </div>
    </div>
  );
};
