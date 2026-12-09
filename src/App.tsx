/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { AndroidFrame } from './components/AndroidFrame';
import { MainTabsScreen } from './components/screens/MainTabsScreen';
import { ChatDetailScreen } from './components/screens/ChatDetailScreen';
import { AuthScreen } from './components/screens/AuthScreen';
import { ActiveCallModal } from './components/modals/ActiveCallModal';
import { CameraCaptureModal } from './components/modals/CameraCaptureModal';
import { NewChatModal } from './components/modals/NewChatModal';
import { NewGroupModal } from './components/modals/NewGroupModal';

const detectMobileViewport = (): boolean => {
  if (typeof window === 'undefined') return false;
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return window.innerWidth < 640 || isStandalone;
};

const AppContent: React.FC = () => {
  const {
    isAuthenticated,
    activeConversationId,
    setActiveConversationId
  } = useApp();

  const [isMobileScreen, setIsMobileScreen] = useState<boolean>(detectMobileViewport);

  useEffect(() => {
    const handleResize = () => {
      setIsMobileScreen(detectMobileViewport());
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <div
      className={`${
        isMobileScreen ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
      } w-full bg-slate-950 text-slate-100 flex flex-col font-sans select-none relative`}
    >
      {/* Main Workspace */}
      <main className={`flex-1 flex overflow-hidden ${isMobileScreen ? 'p-0 m-0 h-full' : 'p-2 sm:p-4'}`}>
        <div className={`w-full flex items-center justify-center ${isMobileScreen ? 'h-full' : 'min-h-full my-auto'}`}>
          <AndroidFrame
            onBack={() => {
              if (activeConversationId) setActiveConversationId(null);
            }}
            showBack={!!activeConversationId}
          >
            {/* If not logged in -> Show Real Authentication / Registration Flow */}
            {!isAuthenticated ? (
              <AuthScreen onComplete={() => {}} />
            ) : activeConversationId ? (
              <ChatDetailScreen />
            ) : (
              <MainTabsScreen />
            )}

            {/* Overlays / Modals */}
            <ActiveCallModal />
            <CameraCaptureModal />
            <NewChatModal />
            <NewGroupModal />
          </AndroidFrame>
        </div>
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
