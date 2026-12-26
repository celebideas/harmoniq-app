import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Shield, FileText, ExternalLink } from 'lucide-react';
import { triggerHaptic } from '../services/themeService';

export type LegalDocType = 'privacy' | 'terms';

interface Props {
  docType: LegalDocType | null;
  onChangeDocType?: (next: LegalDocType) => void;
  onClose: () => void;
}

export const LegalDocumentModal: React.FC<Props> = ({ docType, onChangeDocType, onClose }) => {
  useEffect(() => {
    if (!docType) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [docType, onClose]);

  if (!docType) return null;

  const isPrivacy = docType === 'privacy';
  const externalHref = isPrivacy ? '/privacy' : '/terms';

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isPrivacy ? 'Gizlilik Politikası' : 'Kullanım Koşulları'}
      onClick={onClose}
      className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-backdrop-enter"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[86dvh] ls-vinyl-glass rounded-[28px] shadow-2xl flex flex-col overflow-hidden animate-modal-enter"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 pt-4 sm:pt-5 pb-3.5 border-b border-white/[0.08] flex items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="m3e-tone-transition w-8 h-8 rounded-full bg-[rgba(var(--m3-tonal-primary-rgb,216,238,120),0.14)] text-[var(--m3-tonal-primary,#D8EE78)] flex items-center justify-center shrink-0">
              {isPrivacy ? <Shield className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
            </span>
            <div className="min-w-0">
              <h2 className="text-[13.5px] sm:text-sm font-bold text-[#F6F5F1] leading-tight">
                {isPrivacy ? 'Gizlilik Politikası' : 'Kullanım Koşulları'}
              </h2>
              <p className="text-[11px] text-[#ABA79E]">KVKK &amp; Güncel Metin · Aralık 2026</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href={externalHref}
              target="_blank"
              rel="noopener noreferrer"
              className="h-8 px-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-[#F6F5F1] inline-flex items-center justify-center gap-1 transition"
              title="Yeni sekmede tam sayfa aç"
              aria-label="Tam sayfada aç"
            >
              <span className="hidden sm:inline">Tam Sayfa</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                onClose();
              }}
              className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[#ABA79E] hover:text-white flex items-center justify-center transition cursor-pointer"
              aria-label="Kapat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Switcher Pills */}
        {onChangeDocType && (
          <div className="px-5 pt-3 pb-1 flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                onChangeDocType('privacy');
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                isPrivacy
                  ? 'm3-tonal-cta shadow-sm'
                  : 'bg-white/[0.05] text-[#ABA79E] hover:text-[#F6F5F1]'
              }`}
            >
              Gizlilik Politikası
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                onChangeDocType('terms');
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                !isPrivacy
                  ? 'm3-tonal-cta shadow-sm'
                  : 'bg-white/[0.05] text-[#ABA79E] hover:text-[#F6F5F1]'
              }`}
            >
              Kullanım Koşulları
            </button>
          </div>
        )}

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs leading-relaxed text-[#DDDAD2]">
          {isPrivacy ? (
            <>
              <section className="space-y-1.5">
                <h3 className="text-[13px] font-bold text-[#F6F5F1]">1. Temel Gizlilik İlkemiz</h3>
                <p>
                  Lisphere gereksiz kişisel veri toplamaz ve verilerinizi üçüncü taraf reklam
                  ağlarına satmaz. Görünürlük modunuz (Herkese Açık, Sadece Arkadaşlar veya Hayalet
                  Mod) tamamen kendi kontrolünüzdedir.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-[13px] font-bold text-[#F6F5F1]">2. İşlenen Veriler</h3>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    <strong className="text-[#F6F5F1]">Hesap Bilgileri:</strong> Google veya e-posta
                    girişi sırasında Firebase Authentication üzerinden ad, e-posta ve profil
                    fotoğrafı yalnızca oturum ve bulut senkronizasyonu için işlenir.
                  </li>
                  <li>
                    <strong className="text-[#F6F5F1]">Sosyal &amp; Müzik İzleri:</strong>{' '}
                    Paylaştığınız Saniye İzleri, Bugünün Saniyesi kayıtları, arkadaşlık istekleri ve
                    sohbet mesajları Cloud Firestore’da saklanır.
                  </li>
                  <li>
                    <strong className="text-[#F6F5F1]">Yerel Cihaz Verileri:</strong> Dinleme
                    istatistikleri, favoriler, tema tercihi ve engellenenler listesi cihazınızın
                    yerel depolama alanında tutulur.
                  </li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-[13px] font-bold text-[#F6F5F1]">
                  3. Konum Politikası (GPS Takibi Yoktur)
                </h3>
                <p>
                  Lisphere arka planda GPS konum takibi yapmaz ve kesin konum koordinatlarınızı
                  sunucularında saklamaz. Yalnızca profilde isteğe bağlı seçilen şehir adı gösterilir.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-[13px] font-bold text-[#F6F5F1]">
                  4. KVKK Hakları &amp; Kalıcı Hesap Silme
                </h3>
                <p>
                  6698 sayılı KVKK m. 11 kapsamındaki haklarınıza ek olarak, dilediğiniz zaman{' '}
                  <strong className="text-[#F6F5F1]">
                    Ayarlar → Hesap &amp; Gizlilik → Hesabımı ve Tüm Verilerimi Kalıcı Olarak Sil
                  </strong>{' '}
                  butonuyla tüm bulut kayıtlarınızı (profil, Saniye İzleri, Bugünün Saniyesi) ve
                  yerel verilerinizi tek adımda kalıcı olarak silebilirsiniz.
                </p>
              </section>
            </>
          ) : (
            <>
              <section className="space-y-1.5">
                <h3 className="text-[13px] font-bold text-[#F6F5F1]">1. Hizmetin Kapsamı</h3>
                <p>
                  Lisphere; şarkıların belirli saniyelerinde müzik anıları paylaşmanıza, canlı
                  kürasyon odalarında eşzamanlı dinlemenize ve müzik zevkine dayalı sohbetler
                  kurmanıza yönelik bir sosyal müzik platformudur.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-[13px] font-bold text-[#F6F5F1]">
                  2. Topluluk Kuralları (Sıfır Tolerans)
                </h3>
                <ul className="list-disc pl-4 space-y-1">
                  <li>Hakaret, taciz, nefret söylemi ve tehdit içeren paylaşımlar yasaktır.</li>
                  <li>Spam, dolandırıcılık bağlantıları veya başkasının kimliğine bürünme yasaktır.</li>
                  <li>
                    Rahatsız edici kullanıcıları uygulama içinden anında bildirebilir ve
                    engelleyebilirsiniz; engellenen kişilerin tüm izleri akışınızdan gizlenir.
                  </li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-[13px] font-bold text-[#F6F5F1]">
                  3. Müzik Kaynakları &amp; Üçüncü Taraf Bağlantıları
                </h3>
                <p>
                  Lisphere telifli ses/video dosyalarını sunucularında barındırmaz veya indirmeye
                  açmaz. Gömülü oynatma ve dış platform bağlantıları ilgili hizmet sağlayıcıların
                  koşullarına tabidir.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-[13px] font-bold text-[#F6F5F1]">4. Hesap ve İletişim</h3>
                <p>
                  Topluluk kurallarını ihlal eden hesaplar kısıtlanabilir. Sorularınız ve destek
                  talepleriniz için <strong className="text-[#F6F5F1]">destek@lisphere.app</strong>{' '}
                  adresinden bize ulaşabilirsiniz.
                </p>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
