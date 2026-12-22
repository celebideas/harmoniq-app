import React from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class FirebaseErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let friendly = 'Beklenmeyen bir bağlantı hatası oluştu. Lütfen tekrar deneyin.';
    const rawMsg = String(error?.message || '');
    if (
      rawMsg.includes('Failed to fetch dynamically imported module') ||
      rawMsg.includes('Importing a module script failed') ||
      rawMsg.includes('Unable to preload CSS')
    ) {
      return {
        hasError: true,
        errorMessage:
          'Uygulama modülü yüklenirken ağ kesintisi veya sürüm güncellemesi algılandı. Sayfayı yenileyerek en güncel sürümle devam edebilirsiniz.',
      };
    }
    try {
      const parsed = JSON.parse(rawMsg);
      if (parsed && parsed.operationType) {
        if (String(parsed.error || '').toLowerCase().includes('permission')) {
          friendly =
            'Bu işlem için oturum yetkiniz doğrulanamadı. Google hesabınızla yeniden giriş yaparak devam edebilirsiniz.';
        } else {
          friendly = `Bulut veritabanı senkronizasyonunda bir sorun oluştu (${parsed.operationType}).`;
        }
      }
    } catch {
      if (rawMsg) {
        friendly = rawMsg;
      }
    }
    return { hasError: true, errorMessage: friendly };
  }

  componentDidCatch(error: Error) {
    console.error('[ListenHub ErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0A090F] text-[#F4F3F8] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#14121E] border border-white/10 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-white shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">Bağlantı Kesintisi</h2>
                <p className="text-xs text-zinc-400">ListenHub Bulut Senkronizasyonu</p>
              </div>
            </div>
            <p className="text-sm text-zinc-300 leading-relaxed">{this.state.errorMessage}</p>
            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                className="flex-1 py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition cursor-pointer"
              >
                Tekrar Dene
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sayfayı Yenile</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
