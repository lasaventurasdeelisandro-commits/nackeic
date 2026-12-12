/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { MessageSquarePlus, Video, Smartphone, ShieldCheck, Radio } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { MainTabsScreen } from './components/screens/MainTabsScreen';
import { ChatDetailScreen } from './components/screens/ChatDetailScreen';
import { AuthScreen } from './components/screens/AuthScreen';
import { ActiveCallModal } from './components/modals/ActiveCallModal';
import { CameraCaptureModal } from './components/modals/CameraCaptureModal';
import { NewChatModal } from './components/modals/NewChatModal';
import { NewGroupModal } from './components/modals/NewGroupModal';
import { LiveFeedView } from './components/live/LiveFeedView';
import { NakeicLogo } from './components/common/NakeicLogo';
import { DownloadApkModal } from './components/modals/DownloadApkModal';

const detectMobileViewport = (): boolean => {
  if (typeof window === 'undefined') return false;
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return window.innerWidth < 768 || isStandalone;
};

const DesktopEmptyStage: React.FC = () => {
  const {
    theme,
    activeLiveRooms,
    openLiveRoom,
    setIsNewChatModalOpen,
    contacts,
    createConversation
  } = useApp();
  const [showMobileModal, setShowMobileModal] = useState(false);
  const isDark = theme.mode === 'dark' || (theme.mode === 'system' && true);

  return (
    <div
      className="flex-1 flex flex-col items-center justify-center p-8 text-center relative overflow-y-auto"
      style={{ backgroundColor: isDark ? (theme.oledBlack ? '#000000' : theme.bgDark) : theme.bgLight }}
    >
      <div className="max-w-md w-full space-y-6">
        <div className="flex flex-col items-center space-y-3">
          <NakeicLogo size="lg" variant="full" />
          <div className="space-y-1.5">
            <h2
              className="text-2xl font-extrabold tracking-tight"
              style={{ color: isDark ? '#F8FAFC' : '#0F172A', textWrap: 'balance' }}
            >
              NAKEIC Mensajería y En Vivo
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Selecciona una conversación a la izquierda o conecta al instante con usuarios reales por chat, videollamada o transmisión en vivo.
            </p>
          </div>
        </div>

        {activeLiveRooms.length > 0 && (
          <button
            onClick={() => openLiveRoom(activeLiveRooms[0].id)}
            className="w-full p-4 rounded-2xl bg-rose-600/15 hover:bg-rose-600/25 border border-rose-500/35 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                <Radio className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">
                  {activeLiveRooms.length === 1
                    ? `${activeLiveRooms[0].hostName} está en vivo`
                    : `${activeLiveRooms.length} transmisiones activas ahora`}
                </p>
                <p className="text-xs text-rose-200/80 truncate">
                  {activeLiveRooms[0].title || 'Toca para entrar y deslizar entre creadores'}
                </p>
              </div>
            </div>
            <span className="text-xs font-bold text-rose-300 shrink-0">Ver ahora ›</span>
          </button>
        )}

        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => setIsNewChatModalOpen(true)}
            className="py-3 px-4 rounded-2xl font-bold text-xs text-white flex items-center justify-center gap-2 transition-transform active:scale-[0.98] cursor-pointer shadow-lg"
            style={{ backgroundColor: theme.primaryColor }}
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>Nuevo chat</span>
          </button>

          <button
            onClick={() => openLiveRoom(undefined, true)}
            className="py-3 px-4 rounded-2xl font-bold text-xs text-white bg-rose-600 hover:bg-rose-500 flex items-center justify-center gap-2 transition-transform active:scale-[0.98] cursor-pointer shadow-lg"
          >
            <Video className="w-4 h-4" />
            <span>Transmitir En Vivo</span>
          </button>
        </div>

        <div className="flex items-center justify-center gap-6 pt-2 text-xs text-slate-400">
          <button
            onClick={() => setShowMobileModal(true)}
            className="inline-flex items-center gap-1.5 hover:text-cyan-400 transition-colors cursor-pointer font-medium"
          >
            <Smartphone className="w-4 h-4" />
            <span>Instalar en móvil</span>
          </button>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Cifrado E2EE activo</span>
          </span>
        </div>

        {contacts.length > 0 && (
          <div className="pt-2 border-t border-white/10">
            <p className="text-xs font-semibold text-slate-400 mb-3">
              Conexión rápida ({contacts.filter(c => c.isOnline).length} en línea)
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {contacts.slice(0, 5).map(person => (
                <button
                  key={person.id}
                  onClick={() => createConversation(person).catch(() => {})}
                  className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
                >
                  {person.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <DownloadApkModal isOpen={showMobileModal} onClose={() => setShowMobileModal(false)} />
    </div>
  );
};

const AppContent: React.FC = () => {
  const {
    theme,
    isAuthenticated,
    activeConversationId,
    isLiveFeedOpen,
    setIsLiveFeedOpen,
    pendingLiveNav,
    clearPendingLiveNav
  } = useApp();

  const [isMobileScreen, setIsMobileScreen] = useState<boolean>(detectMobileViewport);
  const [desktopLiveRoomId, setDesktopLiveRoomId] = useState<string | undefined>(undefined);
  const [desktopLiveSetup, setDesktopLiveSetup] = useState<boolean>(false);

  const isDark = theme.mode === 'dark' || (theme.mode === 'system' && true);
  const bgColor = isDark ? (theme.oledBlack ? '#000000' : theme.bgDark) : theme.bgLight;

  useEffect(() => {
    const handleResize = () => {
      setIsMobileScreen(detectMobileViewport());
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (!isMobileScreen && pendingLiveNav) {
      setDesktopLiveRoomId(pendingLiveNav.roomId);
      setDesktopLiveSetup(Boolean(pendingLiveNav.startBroadcast));
      setIsLiveFeedOpen(true);
      clearPendingLiveNav();
    }
  }, [isMobileScreen, pendingLiveNav, clearPendingLiveNav, setIsLiveFeedOpen]);

  // Mobile Native Edge-to-Edge Experience
  if (isMobileScreen) {
    return (
      <div
        className="h-[100dvh] w-full text-slate-100 flex flex-col font-sans select-none overflow-hidden relative pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
        style={{ backgroundColor: bgColor }}
      >
        <main className="flex-1 flex flex-col overflow-hidden relative">
          {!isAuthenticated ? (
            <AuthScreen onComplete={() => {}} />
          ) : activeConversationId ? (
            <ChatDetailScreen />
          ) : (
            <MainTabsScreen />
          )}

          <ActiveCallModal />
          <CameraCaptureModal />
          <NewChatModal />
          <NewGroupModal />
        </main>
      </div>
    );
  }

  // Desktop Full-Viewport Split Workspace
  return (
    <div className="min-h-screen w-full bg-slate-950 text-slate-100 flex items-center justify-center p-3 lg:p-5 font-sans select-none relative">
      {!isAuthenticated ? (
        <div
          className="w-full max-w-[920px] min-h-[600px] rounded-3xl border border-white/10 shadow-2xl overflow-hidden grid md:grid-cols-2"
          style={{ backgroundColor: bgColor }}
        >
          <div className="hidden md:flex flex-col justify-between p-10 bg-gradient-to-br from-slate-900 via-[#0B132B] to-slate-950 border-r border-white/10">
            <div className="flex items-center gap-3">
              <NakeicLogo size="xs" variant="icon" />
              <span className="text-base font-extrabold tracking-widest uppercase text-white">
                NAKEIC
              </span>
            </div>

            <div className="space-y-4">
              <h1 className="text-3xl font-extrabold tracking-tight text-white leading-tight" style={{ textWrap: 'balance' }}>
                Mensajería privada, llamadas y en vivo en un solo lugar.
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed">
                Conéctate desde cualquier teléfono o navegador con tu cuenta de Google, comparte estados de 24 horas y transmite en tiempo real sin límites.
              </p>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-400">
              <span>Cifrado E2EE</span>
              <span aria-hidden="true">·</span>
              <span>Llamadas WebRTC</span>
              <span aria-hidden="true">·</span>
              <span>NAKEIC Live</span>
            </div>
          </div>

          <div className="flex flex-col overflow-hidden">
            <AuthScreen onComplete={() => {}} />
          </div>
        </div>
      ) : (
        <div
          className="w-full max-w-[1400px] h-[94dvh] rounded-3xl border border-white/10 shadow-2xl overflow-hidden flex relative"
          style={{ backgroundColor: bgColor }}
        >
          {/* Left Navigation & Conversation List Sidebar */}
          <aside className="w-[370px] lg:w-[410px] shrink-0 border-r border-white/10 flex flex-col overflow-hidden">
            <MainTabsScreen isDesktopSidebar />
          </aside>

          {/* Right Active Chat / Live Feed / Welcome Stage */}
          <section className="flex-1 flex flex-col overflow-hidden relative">
            {isLiveFeedOpen ? (
              <LiveFeedView
                initialRoomId={desktopLiveRoomId}
                initialStartBroadcast={desktopLiveSetup}
                onExitToChats={() => {
                  setIsLiveFeedOpen(false);
                  setDesktopLiveRoomId(undefined);
                  setDesktopLiveSetup(false);
                }}
              />
            ) : activeConversationId ? (
              <ChatDetailScreen />
            ) : (
              <DesktopEmptyStage />
            )}
          </section>

          <ActiveCallModal />
          <CameraCaptureModal />
          <NewChatModal />
          <NewGroupModal />
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}
