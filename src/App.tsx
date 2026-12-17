/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { MainTabsScreen } from './components/screens/MainTabsScreen';
import { ChatDetailScreen } from './components/screens/ChatDetailScreen';
import { AuthScreen } from './components/screens/AuthScreen';
import { WelcomeMainScreen } from './components/screens/WelcomeMainScreen';
import { ActiveCallModal } from './components/modals/ActiveCallModal';
import { CameraCaptureModal } from './components/modals/CameraCaptureModal';
import { NewChatModal } from './components/modals/NewChatModal';
import { NewGroupModal } from './components/modals/NewGroupModal';
import { Contact } from './types';

const detectMobileViewport = (): boolean => {
  if (typeof window === 'undefined') return false;
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return window.innerWidth < 768 || isStandalone;
};

const shouldAutoEnterOnBoot = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    if (sessionStorage.getItem('nakeic_google_pending') === '1') return true;
  } catch {
    // ignore
  }
  const params = new URLSearchParams(window.location.search);
  return Boolean(params.get('live') || params.get('connect') || params.get('invite'));
};

type PostEnterIntent =
  | { type: 'live'; roomId?: string; startBroadcast?: boolean }
  | { type: 'new_chat' }
  | { type: 'contact'; person: Contact }
  | null;

const AppContent: React.FC = () => {
  const {
    theme,
    isAuthenticated,
    activeConversationId,
    openLiveRoom,
    setIsNewChatModalOpen,
    createConversation,
    activeCall
  } = useApp();

  const [isMobileScreen, setIsMobileScreen] = useState<boolean>(detectMobileViewport);
  const [hasEnteredWorkspace, setHasEnteredWorkspace] = useState<boolean>(shouldAutoEnterOnBoot);
  const [postEnterIntent, setPostEnterIntent] = useState<PostEnterIntent>(null);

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
    if (
      activeCall.status === 'ringing' ||
      activeCall.status === 'connecting' ||
      activeCall.status === 'connected'
    ) {
      setHasEnteredWorkspace(true);
    }
  }, [activeCall.status]);

  const executeIntent = useCallback(
    (intent: PostEnterIntent) => {
      if (!intent) return;
      if (intent.type === 'live') {
        openLiveRoom(intent.roomId, intent.startBroadcast);
      } else if (intent.type === 'new_chat') {
        setIsNewChatModalOpen(true);
      } else if (intent.type === 'contact') {
        createConversation(intent.person).catch(() => {});
      }
    },
    [openLiveRoom, setIsNewChatModalOpen, createConversation]
  );

  // Run any queued post-login destination once authenticated
  useEffect(() => {
    if (isAuthenticated && hasEnteredWorkspace && postEnterIntent) {
      const nextIntent = postEnterIntent;
      setPostEnterIntent(null);
      executeIntent(nextIntent);
    }
  }, [isAuthenticated, hasEnteredWorkspace, postEnterIntent, executeIntent]);

  const handleEnterApp = () => {
    setPostEnterIntent(null);
    setHasEnteredWorkspace(true);
  };

  const handleEnterLive = (roomId?: string, startBroadcast = false) => {
    const intent: PostEnterIntent = { type: 'live', roomId, startBroadcast };
    setHasEnteredWorkspace(true);
    if (isAuthenticated) {
      executeIntent(intent);
    } else {
      setPostEnterIntent(intent);
    }
  };

  const handleEnterNewChat = () => {
    const intent: PostEnterIntent = { type: 'new_chat' };
    setHasEnteredWorkspace(true);
    if (isAuthenticated) {
      executeIntent(intent);
    } else {
      setPostEnterIntent(intent);
    }
  };

  const handleEnterConversation = (person: Contact) => {
    const intent: PostEnterIntent = { type: 'contact', person };
    setHasEnteredWorkspace(true);
    if (isAuthenticated) {
      executeIntent(intent);
    } else {
      setPostEnterIntent(intent);
    }
  };

  const handleAuthComplete = () => {
    setHasEnteredWorkspace(true);
  };

  const handleReturnHome = () => {
    setHasEnteredWorkspace(false);
  };

  // Single unified screen at a time across both mobile and desktop
  return (
    <div
      className={
        isMobileScreen
          ? 'h-[100dvh] w-full text-slate-100 flex flex-col font-sans select-none overflow-hidden relative pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
          : 'min-h-screen w-full bg-slate-950 text-slate-100 flex items-center justify-center p-3 lg:p-5 font-sans select-none relative'
      }
      style={isMobileScreen ? { backgroundColor: bgColor } : undefined}
    >
      <main
        className={
          isMobileScreen
            ? 'flex-1 flex flex-col overflow-hidden relative'
            : !hasEnteredWorkspace || !isAuthenticated
            ? 'w-full max-w-2xl min-h-[620px] max-h-[94dvh] rounded-3xl border border-white/10 shadow-2xl overflow-hidden flex flex-col relative'
            : 'w-full max-w-5xl h-[94dvh] rounded-3xl border border-white/10 shadow-2xl overflow-hidden flex flex-col relative'
        }
        style={!isMobileScreen ? { backgroundColor: bgColor } : undefined}
      >
        {!hasEnteredWorkspace ? (
          <WelcomeMainScreen
            variant="portal"
            onEnter={handleEnterApp}
            onEnterLive={handleEnterLive}
            onEnterNewChat={handleEnterNewChat}
            onEnterConversation={handleEnterConversation}
          />
        ) : !isAuthenticated ? (
          <div className="flex-1 flex flex-col overflow-hidden w-full max-w-md mx-auto">
            <AuthScreen onComplete={handleAuthComplete} onBack={handleReturnHome} />
          </div>
        ) : activeConversationId ? (
          <ChatDetailScreen />
        ) : (
          <MainTabsScreen onReturnHome={handleReturnHome} />
        )}

        <ActiveCallModal />
        {hasEnteredWorkspace && isAuthenticated && (
          <>
            <CameraCaptureModal />
            <NewChatModal />
            <NewGroupModal />
          </>
        )}
      </main>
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
