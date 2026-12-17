import React, { useState, useEffect } from 'react';
import { MessageSquare, Radio, Phone, Settings, Camera, Smartphone, Eye, Users, Video, X, Play } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { NakeicLogo } from '../common/NakeicLogo';
import { Avatar } from '../common/Avatar';
import { ChatsTab } from './ChatsTab';
import { StatusTab } from './StatusTab';
import { CallsTab } from './CallsTab';
import { SettingsTab } from './SettingsTab';
import { DownloadApkModal } from '../modals/DownloadApkModal';

interface MainTabsScreenProps {
  isDesktopSidebar?: boolean;
  onReturnHome?: () => void;
}

export const MainTabsScreen: React.FC<MainTabsScreenProps> = ({
  isDesktopSidebar = false,
  onReturnHome
}) => {
  const {
    activeTab,
    setActiveTab,
    conversations,
    calls,
    statuses,
    setIsCameraOpen,
    activeLiveRooms,
    openLiveRoom: navigateToLiveRoom,
    liveToastNotification,
    dismissLiveToast,
    theme
  } = useApp();

  const [showDownloadModal, setShowDownloadModal] = useState<boolean>(false);
  const [showLiveNowSheet, setShowLiveNowSheet] = useState<boolean>(false);
  const isDark = theme.mode === 'dark' || (theme.mode === 'system' && true);
  const liveRooms = activeLiveRooms;

  useEffect(() => {
    const onOpenWallet = () => {
      setActiveTab('settings');
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('nakeic:settings_subpage', { detail: 'wallet' }));
      }, 40);
    };
    window.addEventListener('nakeic:open_wallet', onOpenWallet);
    return () => window.removeEventListener('nakeic:open_wallet', onOpenWallet);
  }, [setActiveTab]);

  const openLiveRoom = (roomId?: string, startBroadcast = false) => {
    setShowLiveNowSheet(false);
    navigateToLiveRoom(roomId, startBroadcast);
  };

  const totalUnreadChats = conversations.reduce((acc, c) => acc + (c.unreadCount || 0), 0);
  const unreadStatuses = statuses.filter(s => !s.isViewed).length;
  const missedCalls = calls.filter(c => c.direction === 'missed').length;

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden relative">
      {/* Live Creator Notification Toast */}
      {liveToastNotification && (
        <div className="mx-3 mt-2 px-3 py-2 rounded-2xl bg-rose-600 text-white shadow-xl flex items-center justify-between gap-2 z-30">
          <button
            onClick={() => {
              const roomId = liveToastNotification.roomId;
              dismissLiveToast();
              openLiveRoom(roomId);
            }}
            className="flex-1 text-left min-w-0 cursor-pointer"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-bold">
              <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
              <span className="truncate">En vivo · {liveToastNotification.creatorName}</span>
            </div>
            <p className="text-xs font-medium truncate opacity-90">{liveToastNotification.title}</p>
          </button>
          <button
            onClick={dismissLiveToast}
            className="px-2.5 py-1.5 rounded-xl bg-black/25 hover:bg-black/40 text-xs font-semibold cursor-pointer shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Clean Single-Row Top Bar (Brand — Live Trigger — Actions) */}
      <header
        className="h-14 px-3.5 flex items-center justify-between gap-3 border-b shrink-0 z-20"
        style={{
          backgroundColor: isDark ? theme.surfaceDark : theme.surfaceLight,
          borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0'
        }}
      >
        {/* Brand Wordmark */}
        {onReturnHome ? (
          <button
            type="button"
            onClick={onReturnHome}
            title="Volver a NAKEIC Mensajería y En Vivo"
            className="min-h-[44px] flex items-center gap-2.5 min-w-0 shrink-0 cursor-pointer hover:opacity-85 transition-opacity"
          >
            <NakeicLogo size="xs" variant="icon" className="!w-9 !h-9" />
            <span
              className="text-base font-extrabold tracking-tight whitespace-nowrap shrink-0"
              style={{ color: isDark ? '#F8FAFC' : '#0F172A' }}
            >
              NAKEIC
            </span>
          </button>
        ) : (
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <NakeicLogo size="xs" variant="icon" className="!w-9 !h-9" />
            <span
              className="text-base font-extrabold tracking-tight whitespace-nowrap shrink-0"
              style={{ color: isDark ? '#F8FAFC' : '#0F172A' }}
            >
              NAKEIC
            </span>
          </div>
        )}

        {/* Intermittent Live Telemetry Trigger (pulsing only when real streams are live) */}
        <button
          onClick={() => setShowLiveNowSheet(true)}
          title={liveRooms.length > 0 ? `${liveRooms.length} en vivo ahora` : 'Ver o iniciar En Vivo'}
          className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            liveRooms.length > 0
              ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30 animate-pulse'
              : isDark
              ? 'bg-white/5 hover:bg-rose-500/15 text-rose-400 border border-rose-500/25'
              : 'bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200'
          }`}
        >
          <span className="relative flex h-2 w-2 shrink-0">
            {liveRooms.length > 0 && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-90" />
            )}
            <span className={`relative inline-flex rounded-full h-2 w-2 ${liveRooms.length > 0 ? 'bg-white' : 'bg-rose-500'}`} />
          </span>
          <span className="tabular-nums">{liveRooms.length > 0 ? `En Vivo (${liveRooms.length})` : 'En Vivo'}</span>
        </button>

        {/* Actions */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setShowDownloadModal(true)}
            title="Instalar en móvil o compartir"
            aria-label="Instalar en móvil"
            className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl flex items-center justify-center gap-1.5 text-emerald-400 hover:bg-emerald-500/15 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Smartphone className="w-4 h-4 shrink-0" />
            <span className="text-xs font-bold hidden sm:inline">App</span>
          </button>

          <button
            onClick={() => setIsCameraOpen(true)}
            title="Abrir cámara"
            aria-label="Abrir cámara"
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <Camera className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Tab Body */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {activeTab === 'chats' && <ChatsTab isDesktopSidebar={isDesktopSidebar} />}
        {activeTab === 'status' && <StatusTab />}
        {activeTab === 'calls' && <CallsTab />}
        {activeTab === 'settings' && <SettingsTab />}
      </div>

      {/* Bottom Tab Navigation Bar */}
      <nav
        className="h-16 px-2 grid grid-cols-4 items-center border-t shrink-0 z-20"
        style={{
          backgroundColor: isDark ? theme.surfaceDark : theme.surfaceLight,
          borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0'
        }}
      >
        <button
          onClick={() => setActiveTab('chats')}
          className="min-h-[44px] flex flex-col items-center justify-center gap-1 py-1 rounded-xl transition-colors relative cursor-pointer"
          style={{ color: activeTab === 'chats' ? theme.primaryColor : '#94A3B8' }}
        >
          <div className="relative">
            <MessageSquare className="w-5 h-5" />
            {totalUnreadChats > 0 && (
              <span
                className="absolute -top-1.5 -right-2.5 min-w-4 h-4 px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center tabular-nums"
                style={{ backgroundColor: theme.primaryColor }}
              >
                {totalUnreadChats}
              </span>
            )}
          </div>
          <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">Chats</span>
        </button>

        <button
          onClick={() => setActiveTab('status')}
          className="min-h-[44px] flex flex-col items-center justify-center gap-1 py-1 rounded-xl transition-colors relative cursor-pointer"
          style={{ color: activeTab === 'status' ? theme.primaryColor : '#94A3B8' }}
        >
          <div className="relative">
            <Radio className="w-5 h-5" />
            {unreadStatuses > 0 && (
              <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-cyan-400" />
            )}
          </div>
          <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">Estados</span>
        </button>

        <button
          onClick={() => setActiveTab('calls')}
          className="min-h-[44px] flex flex-col items-center justify-center gap-1 py-1 rounded-xl transition-colors relative cursor-pointer"
          style={{ color: activeTab === 'calls' ? theme.primaryColor : '#94A3B8' }}
        >
          <div className="relative">
            <Phone className="w-5 h-5" />
            {missedCalls > 0 && (
              <span className="absolute -top-1.5 -right-2.5 min-w-4 h-4 px-1 rounded-full text-[10px] font-bold text-white bg-rose-500 flex items-center justify-center tabular-nums">
                {missedCalls}
              </span>
            )}
          </div>
          <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">Llamadas</span>
        </button>

        <button
          onClick={() => setActiveTab('settings')}
          className="min-h-[44px] flex flex-col items-center justify-center gap-1 py-1 rounded-xl transition-colors relative cursor-pointer"
          style={{ color: activeTab === 'settings' ? theme.primaryColor : '#94A3B8' }}
        >
          <Settings className="w-5 h-5" />
          <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">Ajustes</span>
        </button>
      </nav>

      {/* Modal Sheet: Who is Live Right Now */}
      {showLiveNowSheet && (
        <div
          onClick={() => setShowLiveNowSheet(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-slate-900 border border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[82vh] text-white"
          >
            <div className="w-10 h-1 bg-slate-700 rounded-full mx-auto mt-2.5 sm:hidden" />
            <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="relative flex h-2.5 w-2.5 shrink-0">
                  {liveRooms.length > 0 && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-90" />
                  )}
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500" />
                </span>
                <div>
                  <h3 className="text-sm font-bold tabular-nums">En Vivo ahora ({liveRooms.length})</h3>
                  <p className="text-xs text-slate-400">Toca para entrar y desliza para cambiar de creador</p>
                </div>
              </div>
              <button
                onClick={() => setShowLiveNowSheet(false)}
                aria-label="Cerrar"
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {liveRooms.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
                    <Radio className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-bold">Nadie está transmitiendo ahora</p>
                  <p className="text-xs text-slate-400">Sé el primero en iniciar un En Vivo con la comunidad.</p>
                </div>
              ) : (
                liveRooms.map((room, idx) => (
                  <button
                    key={room.id}
                    onClick={() => openLiveRoom(room.id)}
                    className="w-full p-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        src={room.lastFrame || room.hostAvatar}
                        name={room.hostName || 'Creador'}
                        size="lg"
                        rounded="2xl"
                        className="ring-2 ring-rose-500/70"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="font-bold text-white truncate">{room.hostName}</span>
                          <span className="text-slate-400 shrink-0 tabular-nums">#{idx + 1}</span>
                        </div>
                        <p className="text-xs text-slate-200 font-medium truncate mt-0.5">{room.title}</p>
                        <div className="flex items-center gap-2 mt-1 text-xs text-slate-400">
                          <span className="flex items-center gap-1 text-cyan-300 font-semibold tabular-nums">
                            <Eye className="w-3.5 h-3.5" />
                            {room.viewerCount}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{room.category}</span>
                        </div>
                      </div>
                    </div>

                    <span className="px-3.5 py-2 rounded-xl bg-rose-600 group-hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 shrink-0">
                      <Play className="w-3.5 h-3.5 fill-white" />
                      <span>Ver</span>
                    </span>
                  </button>
                ))
              )}
            </div>

            <div className="p-4 border-t border-white/10 bg-slate-950/60 flex items-center gap-2">
              <button
                onClick={() => openLiveRoom(undefined, true)}
                className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Video className="w-4 h-4" />
                <span>Transmitir En Vivo</span>
              </button>
              {liveRooms.length > 0 && (
                <button
                  onClick={() => openLiveRoom(liveRooms[0].id)}
                  className="min-h-[44px] py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Users className="w-4 h-4 text-cyan-400" />
                  <span>Feed</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Download / Mobile Install Modal */}
      <DownloadApkModal
        isOpen={showDownloadModal}
        onClose={() => setShowDownloadModal(false)}
      />
    </div>
  );
};
