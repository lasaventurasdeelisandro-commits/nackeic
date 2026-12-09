import React, { useState, useEffect } from 'react';
import { MessageSquare, Radio, Phone, Settings, Camera, Smartphone, Eye, Users, Video, X, Play } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { NakeicLogo } from '../common/NakeicLogo';
import { ChatsTab } from './ChatsTab';
import { StatusTab } from './StatusTab';
import { CallsTab } from './CallsTab';
import { SettingsTab } from './SettingsTab';
import { DownloadApkModal } from '../modals/DownloadApkModal';

export const MainTabsScreen: React.FC = () => {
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
        <div className="mx-3 mt-2 px-3 py-2 rounded-2xl bg-gradient-to-r from-rose-600/95 to-pink-600/95 text-white shadow-xl flex items-center justify-between gap-2 z-30 animate-in fade-in slide-in-from-top-2">
          <button
            onClick={() => {
              const roomId = liveToastNotification.roomId;
              dismissLiveToast();
              openLiveRoom(roomId);
            }}
            className="flex-1 text-left min-w-0 cursor-pointer"
          >
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider">
              <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
              <span>NAKEIC LIVE · {liveToastNotification.creatorName}</span>
            </div>
            <p className="text-xs font-semibold truncate">{liveToastNotification.title}</p>
          </button>
          <button
            onClick={dismissLiveToast}
            className="px-2 py-1 rounded-lg bg-black/25 hover:bg-black/40 text-[10px] font-bold cursor-pointer shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Top Application Bar with Intermittent Global LIVE Indicator */}
      <div
        className="px-3.5 py-2.5 flex items-center justify-between gap-2 border-b shrink-0 z-20 shadow-sm"
        style={{
          backgroundColor: isDark ? theme.surfaceDark : theme.surfaceLight,
          borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0'
        }}
      >
        {/* NAKEIC Brand Emblem */}
        <div className="flex items-center gap-2.5 min-w-0">
          <NakeicLogo size="sm" variant="icon" />
          <div className="flex flex-col justify-center min-w-0">
            <h1
              className="text-[12px] font-extrabold tracking-widest leading-none uppercase opacity-90"
              style={{ color: isDark ? '#E2E8F0' : '#1E293B' }}
            >
              NAKEIC
            </h1>
            <p className="text-[9px] text-cyan-400 font-bold tracking-wider uppercase mt-0.5 truncate">
              Conecta Sin Límites
            </p>
          </div>
        </div>

        {/* Intermittent Pulsing LIVE Space (Always tells users when anyone is LIVE; tap to see who's live) */}
        <button
          onClick={() => setShowLiveNowSheet(true)}
          title={liveRooms.length > 0 ? `${liveRooms.length} personas transmitiendo en vivo` : 'Ver o iniciar NAKEIC LIVE'}
          className={`relative flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wide transition-all cursor-pointer shrink-0 ${
            liveRooms.length > 0
              ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/40 ring-2 ring-rose-400/70 animate-pulse'
              : 'bg-white/5 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30'
          }`}
        >
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            {liveRooms.length > 0 && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-90" />
            )}
            <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${liveRooms.length > 0 ? 'bg-white' : 'bg-rose-500'}`} />
          </span>
          <span>{liveRooms.length > 0 ? `LIVE (${liveRooms.length})` : 'LIVE'}</span>
        </button>

        {/* Quick Camera & Download APK / QR shortcut */}
        <div className="flex items-center gap-1.5 text-slate-300 shrink-0">
          <button
            onClick={() => setShowDownloadModal(true)}
            title="Instalar en Móvil / Ver QR"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 text-xs font-bold transition-all cursor-pointer shadow-sm active:scale-95"
          >
            <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
            <span className="text-[10px] font-black uppercase tracking-wider">Móvil</span>
          </button>

          <button
            onClick={() => setIsCameraOpen(true)}
            title="Abrir Cámara NAKEIC"
            className="p-1.5 rounded-xl hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <Camera className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Intermittent LIVE Ticker Banner (shows clearly when someone is broadcasting across tabs) */}
      {liveRooms.length > 0 && (
        <button
          onClick={() => setShowLiveNowSheet(true)}
          className="w-full px-3.5 py-1.5 bg-gradient-to-r from-rose-600/25 via-rose-500/20 to-amber-500/20 border-b border-rose-500/35 flex items-center justify-between gap-2 text-left cursor-pointer hover:from-rose-600/35 hover:to-amber-500/30 transition-colors shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-1.5 py-0.5 rounded-md bg-rose-600 text-white text-[9px] font-black uppercase tracking-wider animate-pulse shrink-0">
              EN VIVO AHORA
            </span>
            <div className="flex -space-x-1.5 shrink-0">
              {liveRooms.slice(0, 3).map(r => (
                <img
                  key={r.id}
                  src={r.hostAvatar || '/nakeic_logo.jpg'}
                  alt={r.hostName}
                  className="w-5 h-5 rounded-full object-cover ring-2 ring-rose-500"
                />
              ))}
            </div>
            <span className="text-[11px] font-semibold text-white truncate">
              {liveRooms.length === 1
                ? `${liveRooms[0].hostName || 'LIVE'}: ${liveRooms[0].title}`
                : `${liveRooms.map(r => (r.hostName || 'LIVE').split(' ')[0]).slice(0, 3).join(', ')} transmitiendo ahora`}
            </span>
          </div>
          <span className="text-[10px] font-bold text-rose-300 shrink-0">
            Ver quién ›
          </span>
        </button>
      )}

      {/* Main Content Area based on selected Tab */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {activeTab === 'chats' && <ChatsTab />}
        {activeTab === 'status' && <StatusTab />}
        {activeTab === 'calls' && <CallsTab />}
        {activeTab === 'settings' && <SettingsTab />}
      </div>

      {/* Bottom Material 3 Navigation Bar */}
      <div
        className="px-3 py-2 flex items-center justify-around border-t shrink-0 z-20"
        style={{
          backgroundColor: isDark ? theme.surfaceDark : theme.surfaceLight,
          borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0'
        }}
      >
        {/* Tab 1: Chats */}
        <button
          onClick={() => setActiveTab('chats')}
          className="flex flex-col items-center gap-1 py-1 px-3.5 rounded-2xl transition-all relative cursor-pointer"
          style={{
            color: activeTab === 'chats' ? theme.primaryColor : '#94A3B8'
          }}
        >
          <div className="relative">
            <MessageSquare className="w-6 h-6" />
            {totalUnreadChats > 0 && (
              <span
                className="absolute -top-1.5 -right-2.5 min-w-5 h-5 px-1.5 rounded-full text-[11px] font-extrabold text-white flex items-center justify-center shadow-md"
                style={{ backgroundColor: theme.primaryColor }}
              >
                {totalUnreadChats}
              </span>
            )}
          </div>
          <span className="text-[12px] font-bold">Chats</span>
        </button>

        {/* Tab 2: Estados */}
        <button
          onClick={() => setActiveTab('status')}
          className="flex flex-col items-center gap-1 py-1 px-3.5 rounded-2xl transition-all relative cursor-pointer"
          style={{
            color: activeTab === 'status' ? theme.primaryColor : '#94A3B8'
          }}
        >
          <div className="relative">
            <Radio className="w-6 h-6" />
            {unreadStatuses > 0 && (
              <span className="absolute -top-0.5 -right-1 w-2.5 h-2.5 rounded-full bg-cyan-400 ring-2 ring-slate-900" />
            )}
          </div>
          <span className="text-[12px] font-bold">Estados</span>
        </button>

        {/* Tab 3: Llamadas */}
        <button
          onClick={() => setActiveTab('calls')}
          className="flex flex-col items-center gap-1 py-1 px-3.5 rounded-2xl transition-all relative cursor-pointer"
          style={{
            color: activeTab === 'calls' ? theme.primaryColor : '#94A3B8'
          }}
        >
          <div className="relative">
            <Phone className="w-6 h-6" />
            {missedCalls > 0 && (
              <span className="absolute -top-1.5 -right-2.5 min-w-5 h-5 px-1.5 rounded-full text-[11px] font-extrabold text-white bg-rose-500 flex items-center justify-center shadow-md">
                {missedCalls}
              </span>
            )}
          </div>
          <span className="text-[12px] font-bold">Llamadas</span>
        </button>

        {/* Tab 4: Ajustes */}
        <button
          onClick={() => setActiveTab('settings')}
          className="flex flex-col items-center gap-1 py-1 px-3.5 rounded-2xl transition-all relative cursor-pointer"
          style={{
            color: activeTab === 'settings' ? theme.primaryColor : '#94A3B8'
          }}
        >
          <Settings className="w-6 h-6" />
          <span className="text-[12px] font-bold">Ajustes</span>
        </button>
      </div>

      {/* Modal Sheet: Who is Live Right Now */}
      {showLiveNowSheet && (
        <div
          onClick={() => setShowLiveNowSheet(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-slate-900 border border-rose-500/30 shadow-2xl overflow-hidden flex flex-col max-h-[82vh] text-white"
          >
            <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between bg-gradient-to-r from-rose-600/20 to-slate-900">
              <div className="flex items-center gap-2.5">
                <span className="relative flex h-3 w-3">
                  {liveRooms.length > 0 && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-90" />
                  )}
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-rose-500" />
                </span>
                <div>
                  <h3 className="text-sm font-extrabold">Quién está EN VIVO ({liveRooms.length})</h3>
                  <p className="text-[11px] text-slate-300">Toca para entrar y desliza arriba o abajo para cambiar</p>
                </div>
              </div>
              <button
                onClick={() => setShowLiveNowSheet(false)}
                className="p-1.5 rounded-full hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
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
                    className="w-full p-2.5 rounded-2xl bg-white/5 hover:bg-rose-500/15 border border-white/10 hover:border-rose-500/40 flex items-center justify-between gap-3 text-left transition-all cursor-pointer group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative shrink-0">
                        <img
                          src={room.lastFrame || room.hostAvatar || '/nakeic_logo.jpg'}
                          alt={room.hostName}
                          referrerPolicy="no-referrer"
                          className="w-14 h-14 rounded-2xl object-cover ring-2 ring-rose-500"
                        />
                        <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-0.2 rounded-md bg-rose-600 text-[9px] font-black uppercase tracking-wider shadow">
                          LIVE
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-extrabold text-white truncate">{room.hostName}</span>
                          <span className="text-[10px] text-slate-400 shrink-0">#{idx + 1}</span>
                        </div>
                        <p className="text-xs text-slate-200 font-medium truncate mt-0.5">{room.title}</p>
                        <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-400">
                          <span className="flex items-center gap-1 text-cyan-300 font-semibold">
                            <Eye className="w-3 h-3" />
                            {room.viewerCount}
                          </span>
                          <span>· {room.category}</span>
                        </div>
                      </div>
                    </div>

                    <span className="px-3 py-1.5 rounded-xl bg-rose-600 group-hover:bg-rose-500 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 shadow">
                      <Play className="w-3 h-3 fill-white" />
                      <span>Ver</span>
                    </span>
                  </button>
                ))
              )}
            </div>

            <div className="p-3.5 border-t border-white/10 bg-slate-950/60 flex items-center gap-2">
              <button
                onClick={() => openLiveRoom(undefined, true)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shadow-rose-600/25"
              >
                <Video className="w-4 h-4" />
                <span>Transmitir En Vivo</span>
              </button>
              {liveRooms.length > 0 && (
                <button
                  onClick={() => openLiveRoom(liveRooms[0].id)}
                  className="py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Users className="w-4 h-4 text-cyan-400" />
                  <span>Ir al Feed</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Download APK / Mobile Testing Modal */}
      <DownloadApkModal
        isOpen={showDownloadModal}
        onClose={() => setShowDownloadModal(false)}
      />
    </div>
  );
};
