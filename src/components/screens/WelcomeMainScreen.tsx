import React, { useState, useEffect } from 'react';
import {
  ArrowRight,
  Download,
  MessageSquarePlus,
  Radio,
  ShieldCheck,
  Smartphone,
  Video
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Contact, LiveStreamRoom } from '../../types';
import { NakeicLogo } from '../common/NakeicLogo';
import { DownloadApkModal, DownloadModalTab } from '../modals/DownloadApkModal';

interface WelcomeMainScreenProps {
  onEnter: () => void;
  onEnterLive: (roomId?: string, startBroadcast?: boolean) => void;
  onEnterNewChat: () => void;
  onEnterConversation: (person: Contact) => void;
  variant?: 'portal' | 'desktop_stage';
}

export const WelcomeMainScreen: React.FC<WelcomeMainScreenProps> = ({
  onEnter,
  onEnterLive,
  onEnterNewChat,
  onEnterConversation,
  variant = 'portal'
}) => {
  const { theme, isAuthenticated, activeLiveRooms, contacts } = useApp();
  const [showMobileModal, setShowMobileModal] = useState(false);
  const [mobileModalTab, setMobileModalTab] = useState<DownloadModalTab>('qr');
  const [publicLiveRooms, setPublicLiveRooms] = useState<LiveStreamRoom[]>([]);

  const isDark = theme.mode === 'dark' || (theme.mode === 'system' && true);
  const bgColor = isDark ? (theme.oledBlack ? '#000000' : theme.bgDark) : theme.bgLight;
  const liveRooms = activeLiveRooms.length > 0 ? activeLiveRooms : publicLiveRooms;

  useEffect(() => {
    if (isAuthenticated && activeLiveRooms.length > 0) return;
    let active = true;
    fetch('/api/live/rooms')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (active && Array.isArray(d?.rooms)) {
          setPublicLiveRooms(d.rooms);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated, activeLiveRooms.length]);

  const isPortal = variant === 'portal';

  return (
    <div
      className="flex-1 w-full h-full flex flex-col items-center justify-center p-5 sm:p-8 text-center relative overflow-y-auto"
      style={{ backgroundColor: bgColor }}
    >
      <div className="max-w-md w-full my-auto space-y-5 sm:space-y-6">
        {/* Interactive Tap-to-Enter Hero */}
        <button
          type="button"
          onClick={onEnter}
          className={`w-full group flex flex-col items-center space-y-3.5 rounded-3xl p-4 sm:p-5 transition-transform duration-150 active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
            isPortal
              ? isDark
                ? 'hover:bg-white/[0.04]'
                : 'hover:bg-slate-900/[0.04]'
              : ''
          }`}
        >
          <NakeicLogo size="lg" variant="full" />

          <div className="space-y-2">
            <h1
              className="text-2xl sm:text-3xl font-extrabold tracking-tight"
              style={{ color: isDark ? '#F8FAFC' : '#0F172A', textWrap: 'balance' }}
            >
              NAKEIC Mensajería y En Vivo
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed max-w-sm mx-auto">
              {isAuthenticated
                ? 'Toca para entrar al instante y conectar con usuarios reales por chat, videollamada o transmisión en vivo.'
                : 'Mensajería cifrada E2EE, videollamadas WebRTC y transmisiones en vivo abiertas. Toca para entrar.'}
            </p>
          </div>

          {isPortal && (
            <div
              className="w-full min-h-[50px] mt-1 py-3.5 px-5 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2 shadow-xl transition-transform group-hover:scale-[1.01]"
              style={{ backgroundColor: theme.primaryColor }}
            >
              <span>{isAuthenticated ? 'Toca aquí para entrar' : 'Entrar a NAKEIC'}</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </div>
          )}
        </button>

        {/* Active Live Streams Banner (real rooms only) */}
        {liveRooms.length > 0 && (
          <button
            type="button"
            onClick={() => onEnterLive(liveRooms[0].id, false)}
            className="w-full min-h-[56px] p-4 rounded-2xl bg-rose-600/15 hover:bg-rose-600/25 border border-rose-500/35 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                <Radio className="w-5 h-5 animate-pulse" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">
                  {liveRooms.length === 1
                    ? `${liveRooms[0].hostName} está en vivo`
                    : `${liveRooms.length} transmisiones activas ahora`}
                </p>
                <p className="text-xs text-rose-200/80 truncate">
                  {liveRooms[0].title || 'Toca para entrar y deslizar entre creadores'}
                </p>
              </div>
            </div>
            <span className="text-xs font-bold text-rose-300 shrink-0 whitespace-nowrap">Ver ahora ›</span>
          </button>
        )}

        {/* Primary Split Actions */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onEnterNewChat}
            className="min-h-[48px] py-3 px-4 rounded-2xl font-bold text-xs text-white flex items-center justify-center gap-2 transition-transform active:scale-[0.98] cursor-pointer shadow-lg"
            style={{ backgroundColor: isPortal ? 'rgba(255,255,255,0.08)' : theme.primaryColor }}
          >
            <MessageSquarePlus className="w-4 h-4 shrink-0" />
            <span className="whitespace-nowrap">Nuevo chat</span>
          </button>

          <button
            type="button"
            onClick={() => onEnterLive(undefined, true)}
            className="min-h-[48px] py-3 px-4 rounded-2xl font-bold text-xs text-white bg-rose-600 hover:bg-rose-500 flex items-center justify-center gap-2 transition-transform active:scale-[0.98] cursor-pointer shadow-lg"
          >
            <Video className="w-4 h-4 shrink-0" />
            <span className="whitespace-nowrap">Transmitir En Vivo</span>
          </button>
        </div>

        {/* Utility Links */}
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-1 text-xs text-slate-400">
          <button
            type="button"
            onClick={() => {
              setMobileModalTab('qr');
              setShowMobileModal(true);
            }}
            className="min-h-[40px] inline-flex items-center gap-1.5 hover:text-cyan-400 transition-colors cursor-pointer font-medium"
          >
            <Smartphone className="w-4 h-4" />
            <span>Instalar en móvil</span>
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => {
              setMobileModalTab('drive');
              setShowMobileModal(true);
            }}
            className="min-h-[40px] inline-flex items-center gap-1.5 hover:text-blue-400 transition-colors cursor-pointer font-medium"
          >
            <Download className="w-4 h-4" />
            <span>Subir APK a Drive</span>
          </button>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Cifrado E2EE activo</span>
          </span>
        </div>

        {/* Online Real Users Quick Connect */}
        {isAuthenticated && contacts.length > 0 && (
          <div className="pt-3 border-t border-white/10">
            <p className="text-xs font-semibold text-slate-400 mb-3 tabular-nums">
              Conexión rápida ({contacts.filter(c => c.isOnline).length} en línea)
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {contacts.slice(0, 5).map(person => (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => onEnterConversation(person)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
                >
                  {person.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <DownloadApkModal
        isOpen={showMobileModal}
        onClose={() => setShowMobileModal(false)}
        initialTab={mobileModalTab}
      />
    </div>
  );
};
