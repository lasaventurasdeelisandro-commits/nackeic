import React, { createContext, useContext, useState, useEffect, ReactNode, useRef } from 'react';
import {
  ThemeConfig,
  User,
  Conversation,
  Message,
  CallRecord,
  EphemeralStatus,
  Contact,
  ActiveCallState,
  MessageType,
  ChannelItem,
  LiveStreamRoom
} from '../types';
import { PRESET_THEMES } from '../data/appConfig';
import { realtime } from '../services/realtimeService';
import { liveService } from '../services/liveService';
import {
  ensureClientE2eeIdentity,
  getCachedE2eeIdentity,
  parsePublicJwk,
  encryptChatMessageE2ee,
  decryptChatMessageE2ee,
  isE2eeEnvelope
} from '../services/e2eeService';
import { soundEffects } from '../services/soundEffects';
import { signOut, onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  auth,
  db,
  fetchPublicUsersDirectory,
  syncUserProfileToFirestore,
  subscribePublicUsersDirectory,
  setUserOnlinePresenceInFirestore,
  ensureFirestoreDirectChat,
  subscribeFirestoreDirectChats,
  subscribeFirestoreDirectMessages,
  sendFirestoreDirectMessage,
  editFirestoreDirectMessage,
  softDeleteFirestoreDirectMessage,
  subscribeIncomingFirestoreCalls,
  PublicUserDirectoryEntry,
  FirestoreDirectChatEntry
} from '../firebase';

const memoryStorageFallback: Record<string, string> = {};

const safeStorageGet = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key) ?? memoryStorageFallback[key] ?? null;
  } catch {
    return memoryStorageFallback[key] ?? null;
  }
};

const safeStorageSet = (key: string, value: string) => {
  memoryStorageFallback[key] = value;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage restrictions in mobile private mode
  }
};

const safeStorageRemove = (key: string) => {
  delete memoryStorageFallback[key];
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
};

const EMPTY_USER: User = {
  id: '',
  phoneNumber: '',
  displayName: '',
  username: '',
  bio: '',
  avatarUrl: '',
  isOnline: false,
  lastSeen: '',
  fingerprint: ''
};

interface AppContextType {
  // Theme & Appearance
  theme: ThemeConfig;
  setTheme: (theme: ThemeConfig) => void;
  updateThemeColors: (updates: Partial<ThemeConfig>) => void;
  presetThemes: ThemeConfig[];

  // User & Auth
  isAuthenticated: boolean;
  currentUser: User;
  updateCurrentUser: (updates: Partial<User>) => void;
  applyAuthenticatedSession: (user: Partial<User>, token?: string) => void;
  logoutSession: () => Promise<void>;
  registerOrSwitchUser: (userData: { phoneNumber: string; displayName: string; username?: string; bio?: string; avatarUrl?: string; otpCode?: string }) => Promise<void>;
  availableUsers: User[];
  refreshContacts: () => Promise<void>;
  activeLiveRooms: LiveStreamRoom[];
  pendingLiveNav: { roomId?: string; startBroadcast?: boolean; ts: number } | null;
  openLiveRoom: (roomId?: string, startBroadcast?: boolean) => void;
  clearPendingLiveNav: () => void;
  liveToastNotification: { roomId: string; creatorName: string; title: string; category?: string } | null;
  dismissLiveToast: () => void;

  // Navigation
  activeTab: 'chats' | 'status' | 'calls' | 'settings';
  setActiveTab: (tab: 'chats' | 'status' | 'calls' | 'settings') => void;
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  isLiveFeedOpen: boolean;
  setIsLiveFeedOpen: (open: boolean) => void;
  viewingStatus: EphemeralStatus | null;
  setViewingStatus: (status: EphemeralStatus | null) => void;
  isCameraOpen: boolean;
  setIsCameraOpen: (open: boolean) => void;
  isNewChatModalOpen: boolean;
  setIsNewChatModalOpen: (open: boolean) => void;
  isNewGroupModalOpen: boolean;
  setIsNewGroupModalOpen: (open: boolean) => void;

  // Conversations & Messages
  conversations: Conversation[];
  messages: Record<string, Message[]>;
  sendMessage: (conversationId: string, text: string, type?: MessageType, mediaAttachment?: Partial<Message>) => Promise<void>;
  addReaction: (conversationId: string, messageId: string, emoji: string) => void;
  deleteMessage: (conversationId: string, messageId: string) => void;
  deleteMessageForEveryone: (conversationId: string, messageId: string) => void;
  deleteMessagePermanently: (conversationId: string, messageId: string) => void;
  starMessage: (conversationId: string, messageId: string) => void;
  editMessage: (conversationId: string, messageId: string, newText: string) => void;
  votePoll: (conversationId: string, messageId: string, optionId: string) => void;
  openViewOnce: (conversationId: string, messageId: string) => void;
  forwardMessage: (targetConversationId: string, message: Message) => Promise<void>;
  pinMessage: (conversationId: string, messageId: string) => void;
  setDisappearingTimer: (conversationId: string, seconds: number | null) => void;
  createConversation: (contact: Contact) => Promise<string>;
  createGroup: (title: string, memberIds: string[], avatarUrl?: string) => Promise<string>;
  toggleArchiveConversation: (conversationId: string) => void;
  togglePinConversation: (conversationId: string) => void;
  toggleMuteConversation: (conversationId: string) => void;
  toggleMarkUnreadConversation: (conversationId: string) => void;
  clearConversationMessages: (conversationId: string) => void;
  deleteConversation: (conversationId: string) => void;
  updateGroupInfo: (conversationId: string, newInfo: { title?: string; avatarUrl?: string }) => void;
  addGroupMember: (conversationId: string, targetUserId: string) => void;
  removeGroupMember: (conversationId: string, targetUserId: string) => void;
  promoteGroupAdmin: (conversationId: string, targetUserId: string) => void;
  demoteGroupAdmin: (conversationId: string, targetUserId: string) => void;
  updateGroupPermissions: (conversationId: string, permissions: { onlyAdminsCanSend?: boolean; onlyAdminsCanEditInfo?: boolean }) => void;

  // Channels / Novedades
  channels: ChannelItem[];
  toggleFollowChannel: (channelId: string) => void;

  // Calls & Real WebRTC
  calls: CallRecord[];
  activeCall: ActiveCallState;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  startCall: (contactName: string, contactAvatar: string, isVideo: boolean, targetUserId?: string) => Promise<void>;
  startGroupCall: (conversationId: string, isVideo: boolean) => Promise<void>;
  acceptCall: () => Promise<void>;
  rejectCall: () => void;
  endCall: () => void;
  toggleMute: () => void;
  toggleSpeaker: () => void;
  toggleCamera: () => void;
  switchCamera: () => void;

  // Ephemeral Statuses
  statuses: EphemeralStatus[];
  addStatus: (caption: string, mediaUrl?: string, bgHex?: string, privacy?: 'everyone' | 'contacts' | 'nobody') => Promise<void>;
  viewStatus: (statusId: string) => Promise<void>;
  reactToStatus: (statusId: string, emoji: string) => Promise<void>;
  deleteStatus: (statusId: string) => Promise<void>;

  // Contacts
  contacts: Contact[];

  // Network Connection Status
  isOffline: boolean;
  setIsOffline: (offline: boolean) => void;
  isConnectedToServer: boolean;

  // Real Audio Voice Recording Engine
  isRecordingVoice: boolean;
  isRecordingPaused: boolean;
  isRecordingLocked: boolean;
  recordingDuration: number;
  recordedAudioBlob: Blob | null;
  recordedWaveform: number[];
  voiceError: string | null;
  clearVoiceError: () => void;
  startVoiceRecording: () => Promise<void>;
  pauseVoiceRecording: () => void;
  resumeVoiceRecording: () => void;
  setIsRecordingLocked: (locked: boolean) => void;
  stopVoiceRecording: () => void;
  cancelVoiceRecording: () => void;
  sendVoiceRecording: (conversationId: string) => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeConfig>(() => {
    const saved = safeStorageGet('nakeic_theme');
    if (saved) {
      try { return JSON.parse(saved); } catch (e) { /* ignore */ }
    }
    return PRESET_THEMES[0];
  });

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    const token = safeStorageGet('nakeic_auth_token');
    const saved = safeStorageGet('nakeic_user');
    if (!token || !saved) return false;
    try {
      const parsed = JSON.parse(saved);
      return Boolean(parsed && parsed.id && parsed.id !== 'user_me');
    } catch {
      return false;
    }
  });

  const [currentUser, setCurrentUser] = useState<User>(() => {
    const token = safeStorageGet('nakeic_auth_token');
    const saved = safeStorageGet('nakeic_user');
    if (token && saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.id && parsed.id !== 'user_me') {
          return parsed;
        }
      } catch (e) { /* ignore */ }
    }
    return EMPTY_USER;
  });

  const [availableUsers, setAvailableUsers] = useState<User[]>([]);
  const [activeTab, setActiveTab] = useState<'chats' | 'status' | 'calls' | 'settings'>('chats');
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [isLiveFeedOpen, setIsLiveFeedOpen] = useState<boolean>(false);
  const [viewingStatus, setViewingStatus] = useState<EphemeralStatus | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState<boolean>(false);
  const [isNewChatModalOpen, setIsNewChatModalOpen] = useState<boolean>(false);
  const [isNewGroupModalOpen, setIsNewGroupModalOpen] = useState<boolean>(false);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<Record<string, Message[]>>({});
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [statuses, setStatuses] = useState<EphemeralStatus[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [channels, setChannels] = useState<ChannelItem[]>([]);

  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [isConnectedToServer, setIsConnectedToServer] = useState<boolean>(false);
  const [activeLiveRooms, setActiveLiveRooms] = useState<LiveStreamRoom[]>([]);
  const [pendingLiveNav, setPendingLiveNav] = useState<{ roomId?: string; startBroadcast?: boolean; ts: number } | null>(null);
  const [liveToastNotification, setLiveToastNotification] = useState<{ roomId: string; creatorName: string; title: string; category?: string } | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  // WebRTC Media Streams
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  // Real Voice recording state
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [isRecordingPaused, setIsRecordingPaused] = useState(false);
  const [isRecordingLocked, setIsRecordingLocked] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [recordedAudioBlob, setRecordedAudioBlob] = useState<Blob | null>(null);
  const [recordedWaveform, setRecordedWaveform] = useState<number[]>([]);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<any>(null);
  const offlineQueueRef = useRef<{ conversationId: string; text: string; type: MessageType; attachment?: Partial<Message> }[]>([]);
  const localServerUsersRef = useRef<User[]>([]);
  const firestoreDirectoryRef = useRef<PublicUserDirectoryEntry[]>([]);
  const serverConversationsRef = useRef<Conversation[]>([]);
  const cloudDirectChatsRef = useRef<FirestoreDirectChatEntry[]>([]);
  const activeConvIdRef = useRef<string | null>(null);
  const currentUserRef = useRef<User>(currentUser);
  const contactsRef = useRef<Contact[]>(contacts);
  const conversationsRef = useRef<Conversation[]>(conversations);
  const peerJwkCacheRef = useRef<Record<string, JsonWebKey>>({});
  const decryptedPreviewCacheRef = useRef<Record<string, string>>({});

  // Active call state
  const [activeCall, setActiveCall] = useState<ActiveCallState>({
    isActive: false,
    contactName: '',
    contactAvatar: '',
    isVideo: false,
    isMuted: false,
    isSpeaker: true,
    isCameraOff: false,
    isFrontCamera: true,
    durationSeconds: 0,
    status: 'connecting'
  });
  const activeCallRef = useRef<ActiveCallState>(activeCall);
  const callTimerRef = useRef<any>(null);

  const setTheme = (newTheme: ThemeConfig) => {
    setThemeState(newTheme);
    safeStorageSet('nakeic_theme', JSON.stringify(newTheme));
  };

  const updateThemeColors = (updates: Partial<ThemeConfig>) => {
    setThemeState(prev => {
      const updated = { ...prev, ...updates };
      safeStorageSet('nakeic_theme', JSON.stringify(updated));
      return updated;
    });
  };

  useEffect(() => {
    activeConvIdRef.current = activeConversationId;
  }, [activeConversationId]);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  useEffect(() => {
    contactsRef.current = contacts;
  }, [contacts]);

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  const updateCurrentUser = (updates: Partial<User>) => {
    setCurrentUser(prev => {
      const next = { ...prev, ...updates };
      safeStorageSet('nakeic_user', JSON.stringify(next));
      const fbUser = auth.currentUser;
      if (fbUser && fbUser.emailVerified) {
        const cachedE2ee = getCachedE2eeIdentity(next.id, fbUser.uid);
        syncUserProfileToFirestore({
          uid: fbUser.uid,
          displayName: next.displayName || fbUser.displayName || 'Usuario NAKEIC',
          username: next.username || 'usuario_nakeic',
          bio: next.bio || '',
          avatarUrl: next.avatarUrl || '',
          email: fbUser.email || '',
          phoneNumber: next.phoneNumber || undefined,
          e2eePublicKey: cachedE2ee ? JSON.stringify(cachedE2ee.publicJwk) : next.e2eePublicKey,
          e2eeFingerprint: cachedE2ee?.safetyFingerprint || next.fingerprint || undefined
        }).catch(() => {});
      }
      return next;
    });
  };

  // Helper to obtain client Bearer authorization header
  const getAuthHeaders = (): Record<string, string> => {
    const token = safeStorageGet('nakeic_auth_token');
    return token ? { 'Authorization': `Bearer ${token}` } : {};
  };

  const applyAuthenticatedSession = (userData: Partial<User>, token?: string) => {
    if (token) {
      safeStorageSet('nakeic_auth_token', token);
    }
    const fullUser: User = {
      ...EMPTY_USER,
      ...userData,
      isOnline: true,
      lastSeen: 'En línea'
    };
    setCurrentUser(fullUser);
    setIsAuthenticated(true);
    safeStorageSet('nakeic_user', JSON.stringify(fullUser));
    const activeTok = token || safeStorageGet('nakeic_auth_token') || undefined;
    realtime.disconnect();
    if (fullUser.id && activeTok) {
      realtime.connect(fullUser.id, activeTok);
      liveService.connect({
        token: activeTok,
        userId: fullUser.id,
        userName: fullUser.displayName,
        userAvatar: fullUser.avatarUrl
      });
      const fbUid = auth.currentUser?.uid || fullUser.firebaseUid;
      ensureClientE2eeIdentity(fullUser.id, activeTok, fbUid)
        .then(identity => {
          if (!identity) return;
          const pubStr = JSON.stringify(identity.publicJwk);
          setCurrentUser(prev => {
            const next = { ...prev, e2eePublicKey: pubStr, fingerprint: identity.safetyFingerprint };
            safeStorageSet('nakeic_user', JSON.stringify(next));
            return next;
          });
          if (auth.currentUser && auth.currentUser.emailVerified) {
            syncUserProfileToFirestore({
              uid: auth.currentUser.uid,
              displayName: fullUser.displayName || auth.currentUser.displayName || 'Usuario NAKEIC',
              username: fullUser.username || 'usuario_nakeic',
              bio: fullUser.bio || '',
              avatarUrl: fullUser.avatarUrl || '',
              email: auth.currentUser.email || '',
              phoneNumber: fullUser.phoneNumber || undefined,
              e2eePublicKey: pubStr,
              e2eeFingerprint: identity.safetyFingerprint
            }).catch(() => {});
          }
        })
        .catch(() => {});
      fetchInitialData(fullUser.id);
    }
  };

  const logoutSession = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { ...getAuthHeaders() }
      });
    } catch (_) {}
    if (auth.currentUser?.uid) {
      await setUserOnlinePresenceInFirestore(auth.currentUser.uid, false);
    }
    try {
      await signOut(auth);
    } catch (_) {}
    safeStorageRemove('nakeic_auth_token');
    safeStorageRemove('nakeic_user');
    realtime.disconnect();
    liveService.disconnect();
    setIsAuthenticated(false);
    setCurrentUser(EMPTY_USER);
    setActiveConversationId(null);
    setPendingLiveNav(null);
    localServerUsersRef.current = [];
    firestoreDirectoryRef.current = [];
    serverConversationsRef.current = [];
    cloudDirectChatsRef.current = [];
    setConversations([]);
    setMessages({});
    setStatuses([]);
    setContacts([]);
    setCalls([]);
    setChannels([]);
  };

  const dismissLiveToast = () => setLiveToastNotification(null);

  const openLiveRoom = (roomId?: string, startBroadcast = false) => {
    setActiveConversationId(null);
    setActiveTab('chats');
    setIsLiveFeedOpen(true);
    setPendingLiveNav({ roomId, startBroadcast, ts: Date.now() });
  };

  const clearPendingLiveNav = () => setPendingLiveNav(null);

  // Register or Switch User Real Profile (zero simulated local fallback)
  const registerOrSwitchUser = async (userData: { phoneNumber: string; displayName: string; username?: string; bio?: string; avatarUrl?: string; otpCode?: string }) => {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userData)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.user || !data.token) {
      throw new Error(data.error || 'No se pudo completar la autenticación verificada en el servidor.');
    }
    safeStorageSet('nakeic_auth_token', data.token);
    const fullUser: User = {
      ...data.user,
      lastSeen: 'En línea'
    };
    setCurrentUser(fullUser);
    setIsAuthenticated(true);
    safeStorageSet('nakeic_user', JSON.stringify(fullUser));
    realtime.connect(fullUser.id, data.token);
    liveService.connect({
      token: data.token,
      userId: fullUser.id,
      userName: fullUser.displayName,
      userAvatar: fullUser.avatarUrl
    });
    ensureClientE2eeIdentity(fullUser.id, data.token, auth.currentUser?.uid || fullUser.firebaseUid).catch(() => {});
    fetchInitialData(fullUser.id);
  };

  const resolvePeerPublicJwk = async (conversationId: string): Promise<JsonWebKey | null> => {
    const myLocalId = currentUserRef.current.id;
    const myFbUid = auth.currentUser?.uid || currentUserRef.current.firebaseUid;
    const token = safeStorageGet('nakeic_auth_token') || undefined;
    const identity = await ensureClientE2eeIdentity(myLocalId, token, myFbUid);
    if (!identity) return null;

    const conv = conversationsRef.current.find(c => c.id === conversationId)
      || serverConversationsRef.current.find(c => c.id === conversationId);

    if (conv?.isSavedMessages) {
      return identity.publicJwk;
    }
    if (conv && (conv.isGroup || conv.isChannel)) {
      return null;
    }

    if (conversationId.startsWith('dm_')) {
      const cloudChat = cloudDirectChatsRef.current.find(c => c.chatId === conversationId);
      let peerUid: string | undefined;
      if (cloudChat && myFbUid) {
        peerUid = cloudChat.uidA === myFbUid ? cloudChat.uidB : cloudChat.uidA;
      } else if (myFbUid) {
        const parts = conversationId.slice(3).split('_');
        if (parts.length === 2) {
          peerUid = parts[0] === myFbUid ? parts[1] : parts[0];
        }
      }
      if (!peerUid) return null;

      if (peerJwkCacheRef.current[peerUid]) {
        return peerJwkCacheRef.current[peerUid];
      }

      const dirEntry = firestoreDirectoryRef.current.find(u => u.uid === peerUid);
      const parsedDir = parsePublicJwk(dirEntry?.e2eePublicKey);
      if (parsedDir) {
        peerJwkCacheRef.current[peerUid] = parsedDir;
        return parsedDir;
      }

      try {
        const snap = await getDoc(doc(db, 'publicUsers', peerUid));
        if (snap.exists()) {
          const data = snap.data();
          const parsedSnap = parsePublicJwk(data?.e2eePublicKey);
          if (parsedSnap) {
            peerJwkCacheRef.current[peerUid] = parsedSnap;
            return parsedSnap;
          }
        }
      } catch {
        // ignore lookup failure
      }
      return null;
    }

    // Local direct conversation
    const peerId = conv?.memberIds.find(id => id !== myLocalId);
    if (!peerId) return null;

    if (peerJwkCacheRef.current[peerId]) {
      return peerJwkCacheRef.current[peerId];
    }

    const contactMatch = contactsRef.current.find(c => c.id === peerId);
    const parsedContact = parsePublicJwk(contactMatch?.e2eePublicKey);
    if (parsedContact) {
      peerJwkCacheRef.current[peerId] = parsedContact;
      return parsedContact;
    }

    if (token && !peerId.startsWith('fs_')) {
      try {
        const res = await fetch(`/api/e2ee/keys/${encodeURIComponent(peerId)}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.ok) {
          const d = await res.json();
          const parsedApi = parsePublicJwk(d?.bundle?.identityPublicKey);
          if (parsedApi) {
            peerJwkCacheRef.current[peerId] = parsedApi;
            return parsedApi;
          }
        }
      } catch {
        // ignore
      }
    }

    return null;
  };

  const schedulePreviewDecrypt = (conversationId: string, rawLastText: string) => {
    const cacheKey = `${conversationId}:${rawLastText}`;
    if (decryptedPreviewCacheRef.current[cacheKey]) return;
    decryptedPreviewCacheRef.current[cacheKey] = '🔒 Mensaje cifrado E2EE';
    (async () => {
      const token = safeStorageGet('nakeic_auth_token') || undefined;
      const myFbUid = auth.currentUser?.uid || currentUserRef.current.firebaseUid;
      const identity = await ensureClientE2eeIdentity(currentUserRef.current.id, token, myFbUid);
      const peerJwk = await resolvePeerPublicJwk(conversationId);
      const dec = await decryptChatMessageE2ee({
        conversationId,
        rawText: rawLastText,
        localPrivateJwk: identity?.privateJwk,
        localPublicJwk: identity?.publicJwk,
        peerPublicJwk: peerJwk
      });
      if (dec.decrypted && dec.text) {
        decryptedPreviewCacheRef.current[cacheKey] = dec.text;
        setConversations(prev =>
          prev.map(c =>
            c.id === conversationId && c.lastMessage
              ? { ...c, lastMessage: { ...c.lastMessage, text: dec.text, isEncrypted: true } }
              : c
          )
        );
      }
    })().catch(() => {});
  };

  const rebuildMergedContacts = (activeUserIdOverride?: string) => {
    const activeUserId = activeUserIdOverride || currentUserRef.current.id;
    if (!activeUserId) return;

    const myFirebaseUid = auth.currentUser?.uid || currentUserRef.current.firebaseUid;
    const myUsernameLower = (currentUserRef.current.username || '').toLowerCase();
    const mergedUsers: User[] = [...localServerUsersRef.current];

    for (const fsUser of firestoreDirectoryRef.current) {
      if (myFirebaseUid && fsUser.uid === myFirebaseUid) continue;
      const parsedFsJwk = parsePublicJwk(fsUser.e2eePublicKey);
      if (parsedFsJwk) {
        peerJwkCacheRef.current[fsUser.uid] = parsedFsJwk;
      }
      const fsUsernameLower = (fsUser.username || '').toLowerCase();
      const existingIdx = mergedUsers.findIndex(
        u =>
          u.firebaseUid === fsUser.uid ||
          (fsUsernameLower && (u.username || '').toLowerCase() === fsUsernameLower)
      );
      if (existingIdx >= 0) {
        mergedUsers[existingIdx] = {
          ...mergedUsers[existingIdx],
          firebaseUid: fsUser.uid,
          displayName: fsUser.displayName || mergedUsers[existingIdx].displayName,
          avatarUrl: fsUser.avatarUrl || mergedUsers[existingIdx].avatarUrl,
          bio: fsUser.bio || mergedUsers[existingIdx].bio,
          isOnline: Boolean(fsUser.isOnline || mergedUsers[existingIdx].isOnline),
          fingerprint: fsUser.e2eeFingerprint || mergedUsers[existingIdx].fingerprint,
          e2eePublicKey: fsUser.e2eePublicKey || mergedUsers[existingIdx].e2eePublicKey
        };
      } else {
        mergedUsers.push({
          id: `fs_${fsUser.uid}`,
          firebaseUid: fsUser.uid,
          phoneNumber: '',
          displayName: fsUser.displayName,
          username: fsUser.username,
          bio: fsUser.bio || 'Usuario en NAKEIC',
          avatarUrl: fsUser.avatarUrl || '',
          isOnline: fsUser.isOnline,
          lastSeen: fsUser.isOnline ? 'En línea' : '',
          fingerprint: fsUser.e2eeFingerprint || '',
          e2eePublicKey: fsUser.e2eePublicKey
        });
      }
    }

    setAvailableUsers(mergedUsers);
    const contactsList: Contact[] = mergedUsers
      .filter(u => {
        if (u.id === activeUserId) return false;
        if (myFirebaseUid && u.firebaseUid === myFirebaseUid) return false;
        if (myUsernameLower && (u.username || '').toLowerCase() === myUsernameLower && u.id.startsWith('fs_')) return false;
        return true;
      })
      .map(u => ({
        id: u.id,
        firebaseUid: u.firebaseUid,
        name: u.displayName,
        username: u.username,
        phoneNumber: u.phoneNumber || '',
        avatarUrl: u.avatarUrl || '',
        bio: u.bio || '',
        isRegistered: true,
        isOnline: Boolean(u.isOnline),
        lastSeen: u.lastSeen,
        e2eePublicKey: u.e2eePublicKey,
        e2eeFingerprint: u.fingerprint || undefined
      }));
    setContacts(contactsList);
  };

  const mergeAndSetConversations = () => {
    const myUid = auth.currentUser?.uid || currentUserRef.current.firebaseUid || '';
    const myLocalId = currentUserRef.current.id;

    const cloudMapped: Conversation[] = cloudDirectChatsRef.current.map(c => {
      const amA = c.uidA === myUid;
      const peerUid = amA ? c.uidB : c.uidA;
      const peerFromFs = firestoreDirectoryRef.current.find(u => u.uid === peerUid);
      const peerFromLocal = localServerUsersRef.current.find(u => u.firebaseUid === peerUid);
      const peerMemberId = peerFromLocal?.id || `fs_${peerUid}`;
      const peerTitle = peerFromFs?.displayName || peerFromLocal?.displayName || (amA ? c.nameB : c.nameA);
      const peerAvatar = peerFromFs?.avatarUrl || peerFromLocal?.avatarUrl || (amA ? c.avatarB : c.avatarA) || '/nakeic_logo.jpg';

      let lastTextDisplay = c.lastMessageText;
      let lastIsEnc = false;
      if (lastTextDisplay && isE2eeEnvelope(lastTextDisplay)) {
        lastIsEnc = true;
        const cacheKey = `${c.chatId}:${lastTextDisplay}`;
        const cached = decryptedPreviewCacheRef.current[cacheKey];
        if (cached) {
          lastTextDisplay = cached;
        } else {
          schedulePreviewDecrypt(c.chatId, lastTextDisplay);
          lastTextDisplay = '🔒 Mensaje cifrado E2EE';
        }
      }

      return {
        id: c.chatId,
        title: peerTitle,
        isGroup: false,
        avatarUrl: peerAvatar,
        unreadCount: 0,
        isPinned: false,
        isMuted: false,
        memberIds: [myLocalId, peerMemberId],
        lastMessage: lastTextDisplay
          ? {
              id: 'last_' + c.chatId,
              conversationId: c.chatId,
              senderId: c.lastMessageSenderUid === myUid ? myLocalId : peerMemberId,
              senderName: c.lastMessageSenderUid === myUid ? currentUserRef.current.displayName : peerTitle,
              text: lastTextDisplay,
              type: 'text',
              status: 'delivered',
              timestamp: c.updatedAtMs,
              isEncrypted: lastIsEnc
            }
          : undefined
      };
    });

    const serverFiltered = serverConversationsRef.current.filter(c => {
      if (c.isGroup || c.isSavedMessages || c.isChannel) return true;
      // Avoid duplicate 1-on-1 Express chat if a cloud dm_ chat exists for the same peer
      const peerId = c.memberIds.find(id => id !== myLocalId);
      const peerLocal = localServerUsersRef.current.find(u => u.id === peerId);
      if (peerLocal?.firebaseUid && cloudMapped.some(cc => cc.memberIds.includes(peerId || ''))) {
        return false;
      }
      return true;
    }).map(c => {
      const rawLast = c.lastMessage?.text;
      if (rawLast && isE2eeEnvelope(rawLast)) {
        const cacheKey = `${c.id}:${rawLast}`;
        const cached = decryptedPreviewCacheRef.current[cacheKey];
        if (cached) {
          return { ...c, lastMessage: { ...c.lastMessage!, text: cached, isEncrypted: true } };
        }
        schedulePreviewDecrypt(c.id, rawLast);
        return { ...c, lastMessage: { ...c.lastMessage!, text: '🔒 Mensaje cifrado E2EE', isEncrypted: true } };
      }
      return c;
    });

    setConversations(prev => {
      const prevMap = new Map(prev.map(item => [item.id, item]));
      const mergedCloud = cloudMapped.map(cm => {
        const old = prevMap.get(cm.id);
        return {
          ...cm,
          isPinned: old?.isPinned ?? cm.isPinned,
          isMuted: old?.isMuted ?? cm.isMuted,
          isArchived: old?.isArchived ?? cm.isArchived,
          unreadCount: activeConvIdRef.current === cm.id ? 0 : old?.unreadCount ?? cm.unreadCount
        };
      });
      return [...mergedCloud, ...serverFiltered];
    });
  };

  // Refresh Users / Contacts Directory (Server + Global Firestore Public Profiles)
  const refreshContacts = async (userIdOverride?: string): Promise<void> => {
    const activeUserId = userIdOverride || currentUser.id;
    if (!activeUserId) return;

    try {
      const [usersRes, firestoreUsers] = await Promise.all([
        fetch('/api/users').catch(() => null),
        auth.currentUser?.uid ? fetchPublicUsersDirectory().catch(() => []) : Promise.resolve([])
      ]);

      const localUsers: any[] = usersRes && usersRes.ok ? await usersRes.json().catch(() => []) : [];
      localServerUsersRef.current = Array.isArray(localUsers) ? localUsers : [];
      if (Array.isArray(firestoreUsers) && firestoreUsers.length > 0) {
        firestoreDirectoryRef.current = firestoreUsers;
      }
      rebuildMergedContacts(activeUserId);
      mergeAndSetConversations();
    } catch (e) {
      console.warn('Notice refreshing contacts directory:', e);
    }
  };

  // Initial Data Fetcher from Server
  const fetchInitialData = async (userId: string) => {
    try {
      const authHeader = getAuthHeaders();

      // 1. Fetch Users / Contacts (server + global Firestore directory)
      await refreshContacts(userId);

      // 2. Fetch Conversations
      const convsRes = await fetch(`/api/conversations?userId=${userId}`, { headers: authHeader });
      if (convsRes.ok) {
        const convsList: any[] = await convsRes.json();
        const mapped: Conversation[] = Array.isArray(convsList)
          ? convsList.map(c => ({
              id: c.id,
              title: c.title,
              isGroup: c.type === 'group',
              avatarUrl: c.avatarUrl || '/nakeic_logo.jpg',
              unreadCount: c.unreadCounts?.[userId] || 0,
              isPinned: !!c.isPinned,
              isMuted: !!c.isMuted,
              isSavedMessages: !!c.isSavedMessages,
              isBusiness: !!c.isBusiness,
              isChannel: !!c.isChannel,
              channelSubscribers: c.channelSubscribers,
              label: c.label,
              businessProfile: c.businessProfile,
              memberIds: c.participantIds || [],
              lastMessage: c.lastMessageText ? {
                id: 'last_' + c.id,
                conversationId: c.id,
                senderId: '',
                senderName: '',
                text: c.lastMessageText,
                type: 'text',
                status: 'delivered',
                timestamp: c.lastMessageTime || Date.now()
              } : undefined
            }))
          : [];
        serverConversationsRef.current = mapped;
        mergeAndSetConversations();
      }

      // 3. Fetch Statuses
      const statusesRes = await fetch('/api/statuses', { headers: authHeader });
      if (statusesRes.ok) {
        const statusList: any[] = await statusesRes.json();
        if (Array.isArray(statusList)) {
          setStatuses(statusList.map(s => ({
            id: s.id,
            userId: s.userId,
            userName: s.userName,
            userAvatar: s.userAvatar,
            mediaUrl: s.mediaUrl,
            textCaption: s.textCaption,
            bgHex: s.bgHex || '#0077B6',
            timestamp: s.timestamp,
            expiresAt: s.expiresAt || s.timestamp + 86400000,
            privacy: s.privacy || 'everyone',
            views: s.views || [],
            reactions: s.reactions || [],
            isViewed: Array.isArray(s.views) ? s.views.some((v: any) => v.userId === userId) : false
          })));
        }
      }
    } catch (e) {
      console.warn('Notice loading initial data:', e);
    }
  };

  // Fetch / Subscribe to conversation messages when conversation opens
  useEffect(() => {
    if (!activeConversationId) return;
    let cancelled = false;

    if (activeConversationId.startsWith('dm_')) {
      const myUid = auth.currentUser?.uid || currentUserRef.current.firebaseUid || '';
      let initialSnapshotLoaded = false;
      let prevCount = 0;

      const unsubMessages = subscribeFirestoreDirectMessages(
        activeConversationId,
        async fsMsgs => {
          const token = safeStorageGet('nakeic_auth_token') || undefined;
          const identity = await ensureClientE2eeIdentity(currentUserRef.current.id, token, myUid);
          const peerJwk = await resolvePeerPublicJwk(activeConversationId);

          const mapped: Message[] = await Promise.all(
            fsMsgs.map(async m => {
              if (m.isDeleted) {
                return {
                  id: m.id,
                  conversationId: activeConversationId,
                  senderId: m.senderUid === myUid ? currentUserRef.current.id : `fs_${m.senderUid}`,
                  senderName: m.senderName,
                  text: 'Este mensaje fue eliminado.',
                  type: m.type,
                  status: 'delivered',
                  timestamp: m.createdAtMs,
                  isEdited: m.isEdited,
                  isDeletedForEveryone: true,
                  isEncrypted: false
                };
              }
              const dec = await decryptChatMessageE2ee({
                conversationId: activeConversationId,
                rawText: m.text,
                localPrivateJwk: identity?.privateJwk,
                localPublicJwk: identity?.publicJwk,
                peerPublicJwk: peerJwk
              });

              return {
                id: m.id,
                conversationId: activeConversationId,
                senderId: m.senderUid === myUid ? currentUserRef.current.id : `fs_${m.senderUid}`,
                senderName: m.senderName,
                text: dec.text,
                type: m.type,
                status: 'delivered',
                timestamp: m.createdAtMs,
                mediaUrl: dec.mediaUrl ?? m.mediaUrl,
                fileName: dec.fileName ?? m.fileName,
                fileSize: dec.fileSize ?? m.fileSize,
                durationSeconds: m.durationSeconds,
                isEdited: m.isEdited,
                isDeletedForEveryone: m.isDeleted,
                isEncrypted: dec.wasEncrypted,
                replyTo: m.replyToId
                  ? {
                      id: m.replyToId,
                      senderName: 'Mensaje',
                      text: dec.replyToText ?? m.replyToText ?? '',
                      type: 'text'
                    }
                  : undefined
              };
            })
          );

          if (cancelled) return;

          if (initialSnapshotLoaded && mapped.length > prevCount) {
            const latest = mapped[mapped.length - 1];
            if (latest && latest.senderId !== currentUserRef.current.id) {
              try {
                const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.frequency.setValueAtTime(800, ctx.currentTime);
                gain.gain.setValueAtTime(0.08, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
                osc.start();
                osc.stop(ctx.currentTime + 0.2);
              } catch {}
            }
          }
          initialSnapshotLoaded = true;
          prevCount = mapped.length;

          setMessages(prev => ({
            ...prev,
            [activeConversationId]: mapped
          }));
        }
      );

      setConversations(prev =>
        prev.map(c => (c.id === activeConversationId ? { ...c, unreadCount: 0 } : c))
      );

      return () => {
        cancelled = true;
        unsubMessages();
      };
    }

    fetch(`/api/messages?conversationId=${activeConversationId}`, {
      headers: getAuthHeaders()
    })
      .then(res => res.ok ? res.json() : [])
      .then(async serverMsgs => {
        if (!Array.isArray(serverMsgs) || serverMsgs.length === 0 || cancelled) return;
        const token = safeStorageGet('nakeic_auth_token') || undefined;
        const identity = await ensureClientE2eeIdentity(
          currentUserRef.current.id,
          token,
          auth.currentUser?.uid || currentUserRef.current.firebaseUid
        );
        const peerJwk = await resolvePeerPublicJwk(activeConversationId);

        const mapped: Message[] = await Promise.all(
          serverMsgs.map(async m => {
            const dec = await decryptChatMessageE2ee({
              conversationId: activeConversationId,
              rawText: m.text || '',
              localPrivateJwk: identity?.privateJwk,
              localPublicJwk: identity?.publicJwk,
              peerPublicJwk: peerJwk
            });
            return {
              id: m.id,
              conversationId: m.conversationId,
              senderId: m.senderId,
              senderName: m.senderName,
              text: dec.text,
              type: m.type as MessageType,
              status: m.status,
              timestamp: m.timestamp,
              mediaUrl: dec.mediaUrl ?? m.mediaUrl,
              fileName: dec.fileName ?? m.fileName,
              fileSize: dec.fileSize ?? m.fileSize,
              durationSeconds: m.durationSeconds,
              waveform: m.waveform,
              location: m.location,
              contact: m.contact,
              poll: m.poll,
              productCard: m.productCard,
              isSilent: m.isSilent,
              isScheduled: m.isScheduled,
              scheduledTime: m.scheduledTime,
              viewsCount: m.viewsCount,
              isStarred: m.isStarred,
              isPinned: m.isPinned,
              isEdited: m.isEdited,
              isDeletedForEveryone: m.isDeletedForEveryone,
              deletedForUserIds: m.deletedForUserIds,
              isEncrypted: dec.wasEncrypted,
              reactions: m.reactions,
              replyTo: m.replyToId
                ? {
                    id: m.replyToId,
                    senderName: 'Mensaje',
                    text: dec.replyToText ?? m.replyToText ?? '',
                    type: 'text'
                  }
                : undefined
            };
          })
        );
        if (!cancelled) {
          setMessages(prev => ({
            ...prev,
            [activeConversationId]: mapped
          }));
        }
      })
      .catch(() => {});

    // Notify server that active conversation is read
    realtime.send('chat:mark_read', {
      conversationId: activeConversationId,
      userId: currentUser.id
    });

    return () => {
      cancelled = true;
    };
  }, [activeConversationId, currentUser.id, currentUser.firebaseUid]);

  const flushOfflineQueue = () => {
    if (offlineQueueRef.current.length === 0) return;
    const queued = [...offlineQueueRef.current];
    offlineQueueRef.current = [];
    queued.forEach(item => {
      const msgId = `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      realtime.send('chat:send_message', {
        id: msgId,
        conversationId: item.conversationId,
        senderId: currentUser.id,
        text: item.text,
        messageType: item.type,
        mediaUrl: item.attachment?.mediaUrl,
        fileName: item.attachment?.fileName,
        fileSize: item.attachment?.fileSize,
        durationSeconds: item.attachment?.durationSeconds,
        waveform: item.attachment?.waveform,
        location: item.attachment?.location,
        contact: item.attachment?.contact,
        poll: item.attachment?.poll,
        productCard: item.attachment?.productCard,
        isSilent: item.attachment?.isSilent,
        isScheduled: item.attachment?.isScheduled,
        scheduledTime: item.attachment?.scheduledTime,
        replyToId: item.attachment?.replyTo?.id,
        replyToText: item.attachment?.replyTo?.text
      });
    });
  };

  useEffect(() => {
    if (!isOffline && isConnectedToServer) {
      flushOfflineQueue();
    }
  }, [isOffline, isConnectedToServer]);

  // Connect WebSocket on authenticated user mount & register real-time event listeners
  useEffect(() => {
    const token = safeStorageGet('nakeic_auth_token');
    if (!isAuthenticated || !currentUser.id || !token) return;

    // Validate stored session token against live backend before trusting persisted UI state
    fetch('/api/auth/sessions', {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => {
        if (res.status === 401) {
          safeStorageRemove('nakeic_auth_token');
          safeStorageRemove('nakeic_user');
          realtime.disconnect();
          setIsAuthenticated(false);
          setCurrentUser(EMPTY_USER);
        }
      })
      .catch(() => {});

    realtime.connect(currentUser.id, token);
    realtime.refreshIceServers();
    fetchInitialData(currentUser.id);

    let unsubCloudUsers: (() => void) | null = null;
    let unsubCloudChats: (() => void) | null = null;
    let unsubCloudCalls: (() => void) | null = null;

    const cleanupCloudListeners = () => {
      try { unsubCloudUsers?.(); } catch {}
      try { unsubCloudChats?.(); } catch {}
      try { unsubCloudCalls?.(); } catch {}
      unsubCloudUsers = null;
      unsubCloudChats = null;
      unsubCloudCalls = null;
    };

    const unsubFirebaseSync = onAuthStateChanged(auth, fbUser => {
      cleanupCloudListeners();
      if (!fbUser) return;

      if (currentUserRef.current.firebaseUid !== fbUser.uid) {
        setCurrentUser(prev => {
          const next = { ...prev, firebaseUid: fbUser.uid };
          safeStorageSet('nakeic_user', JSON.stringify(next));
          return next;
        });
      }

      if (fbUser.emailVerified) {
        const activeTok = safeStorageGet('nakeic_auth_token') || undefined;
        ensureClientE2eeIdentity(currentUserRef.current.id, activeTok, fbUser.uid)
          .then(identity => {
            const pubStr = identity ? JSON.stringify(identity.publicJwk) : undefined;
            if (identity) {
              setCurrentUser(prev => {
                const next = { ...prev, firebaseUid: fbUser.uid, e2eePublicKey: pubStr, fingerprint: identity.safetyFingerprint };
                safeStorageSet('nakeic_user', JSON.stringify(next));
                return next;
              });
            }
            return syncUserProfileToFirestore({
              uid: fbUser.uid,
              displayName: currentUserRef.current.displayName || fbUser.displayName || 'Usuario NAKEIC',
              username: currentUserRef.current.username || 'usuario_nakeic',
              bio: currentUserRef.current.bio || '',
              avatarUrl: currentUserRef.current.avatarUrl || '',
              email: fbUser.email || '',
              phoneNumber: currentUserRef.current.phoneNumber || undefined,
              e2eePublicKey: pubStr,
              e2eeFingerprint: identity?.safetyFingerprint
            });
          })
          .catch(() => {});
      }

      unsubCloudUsers = subscribePublicUsersDirectory(fsUsers => {
        firestoreDirectoryRef.current = fsUsers;
        rebuildMergedContacts(currentUserRef.current.id);
        mergeAndSetConversations();
      });

      unsubCloudChats = subscribeFirestoreDirectChats(fbUser.uid, fsChats => {
        cloudDirectChatsRef.current = fsChats;
        mergeAndSetConversations();
      });

      unsubCloudCalls = subscribeIncomingFirestoreCalls(fbUser.uid, incomingCall => {
        if (activeCallRef.current.isActive) return;
        const matchedPeer = contactsRef.current.find(c => c.firebaseUid === incomingCall.callerUid);
        setActiveCall({
          isActive: true,
          isIncoming: true,
          contactName: incomingCall.callerName || matchedPeer?.name || 'Usuario NAKEIC',
          contactAvatar: incomingCall.callerAvatar || matchedPeer?.avatarUrl || '/nakeic_logo.jpg',
          callerId: matchedPeer?.id || `fs_${incomingCall.callerUid}`,
          cloudCallId: incomingCall.callId,
          isVideo: incomingCall.isVideo,
          isMuted: false,
          isSpeaker: true,
          isCameraOff: false,
          isFrontCamera: true,
          durationSeconds: 0,
          status: 'ringing',
          offerSdp: incomingCall.offerSdp,
          callerE2eePubKey: incomingCall.callerE2eePubKey,
          callerFrameE2ee: incomingCall.callerFrameE2ee,
          e2eeEnabled: Boolean(incomingCall.callerE2eePubKey)
        });
        soundEffects.startIncomingCallSound();
      });

      try {
        const params = new URLSearchParams(window.location.search);
        const connectParam = params.get('connect') || params.get('invite');
        if (connectParam && connectParam.startsWith('fs_') && fbUser.emailVerified) {
          const targetFbUid = connectParam.slice(3);
          if (targetFbUid && targetFbUid !== fbUser.uid) {
            const peer = contactsRef.current.find(c => c.firebaseUid === targetFbUid);
            ensureFirestoreDirectChat(
              {
                uid: fbUser.uid,
                displayName: currentUserRef.current.displayName || fbUser.displayName || 'Usuario NAKEIC',
                avatarUrl: currentUserRef.current.avatarUrl || ''
              },
              {
                uid: targetFbUid,
                displayName: peer?.name || 'Usuario NAKEIC',
                avatarUrl: peer?.avatarUrl || ''
              }
            )
              .then(chat => setActiveConversationId(chat.chatId))
              .catch(() => {});
            window.history.replaceState({}, '', window.location.pathname);
          }
        }
      } catch {}
    });

    // Connect global NAKEIC Live WebSocket with authenticated identity so live rooms & alerts arrive immediately
    liveService.connect({
      token,
      userId: currentUser.id,
      userName: currentUser.displayName,
      userAvatar: currentUser.avatarUrl
    });

    fetch('/api/live/rooms')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (Array.isArray(d?.rooms)) {
          setActiveLiveRooms(d.rooms);
        }
      })
      .catch(() => {});

    const unsubLiveRooms = liveService.on('live:rooms_list', d => {
      if (Array.isArray(d?.rooms)) {
        setActiveLiveRooms(d.rooms);
      }
    });

    const unsubLiveStats = liveService.on('live:room_stats', d => {
      if (!d?.roomId) return;
      setActiveLiveRooms(prev =>
        prev.map(r =>
          r.id === d.roomId
            ? {
                ...r,
                viewerCount: d.viewerCount ?? r.viewerCount,
                likesCount: d.likesCount ?? r.likesCount,
                hypeLevel: d.hypeLevel ?? r.hypeLevel
              }
            : r
        )
      );
    });

    // Support direct deep links (?live=<roomId> or ?connect=<userId>)
    try {
      const params = new URLSearchParams(window.location.search);
      const liveParam = params.get('live');
      const connectParam = params.get('connect') || params.get('invite');
      if (liveParam) {
        setActiveConversationId(null);
        setActiveTab('chats');
        setPendingLiveNav({ roomId: liveParam, ts: Date.now() });
        window.history.replaceState({}, '', window.location.pathname);
      } else if (connectParam && connectParam !== currentUser.id && !connectParam.startsWith('fs_')) {
        fetch('/api/conversations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            creatorId: currentUser.id,
            type: 'direct',
            participantIds: [currentUser.id, connectParam]
          })
        })
          .then(r => (r.ok ? r.json() : null))
          .then(conv => {
            if (conv?.id) {
              setActiveConversationId(conv.id);
              fetchInitialData(currentUser.id);
            }
          })
          .catch(() => {});
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch (_) {}

    const unsubAuthErr = realtime.on('auth:error', () => {
      safeStorageRemove('nakeic_auth_token');
      safeStorageRemove('nakeic_user');
      realtime.disconnect();
      setIsAuthenticated(false);
      setCurrentUser(EMPTY_USER);
    });

    // 1. Connection status
    const unsubConn = realtime.on('connection:change', data => {
      setIsConnectedToServer(data.isConnected);
      if (data.isConnected && !isOffline) {
        flushOfflineQueue();
      }
    });

    // 1b. Newly created direct or group conversation real-time sync
    const unsubConvCreated = realtime.on('chat:conversation_created', data => {
      const c = data?.conversation;
      if (!c?.id) return;
      const mapped: Conversation = {
        id: c.id,
        title: c.title,
        isGroup: c.type === 'group',
        avatarUrl: c.avatarUrl || '/nakeic_logo.jpg',
        unreadCount: c.unreadCounts?.[currentUser.id] || 0,
        isPinned: !!c.isPinned,
        isMuted: !!c.isMuted,
        isSavedMessages: !!c.isSavedMessages,
        isBusiness: !!c.isBusiness,
        isChannel: !!c.isChannel,
        channelSubscribers: c.channelSubscribers,
        label: c.label,
        businessProfile: c.businessProfile,
        memberIds: c.participantIds || [],
        lastMessage: c.lastMessageText
          ? {
              id: 'last_' + c.id,
              conversationId: c.id,
              senderId: '',
              senderName: '',
              text: c.lastMessageText,
              type: 'text',
              status: 'delivered',
              timestamp: c.lastMessageTime || Date.now()
            }
          : undefined
      };
      setConversations(prev => {
        if (prev.some(existing => existing.id === mapped.id)) {
          return prev.map(existing => (existing.id === mapped.id ? { ...existing, ...mapped } : existing));
        }
        return [mapped, ...prev];
      });
    });

    // 2. Incoming real-time message (decrypts E2EE envelope seamlessly)
    const unsubMsg = realtime.on('chat:new_message', async data => {
      const { message, conversation } = data;
      const convId = message.conversationId;

      const token = safeStorageGet('nakeic_auth_token') || undefined;
      const identity = await ensureClientE2eeIdentity(
        currentUserRef.current.id,
        token,
        auth.currentUser?.uid || currentUserRef.current.firebaseUid
      );
      const peerJwk = await resolvePeerPublicJwk(convId);
      const dec = await decryptChatMessageE2ee({
        conversationId: convId,
        rawText: message.text || '',
        localPrivateJwk: identity?.privateJwk,
        localPublicJwk: identity?.publicJwk,
        peerPublicJwk: peerJwk
      });

      const formattedMsg: Message = {
        id: message.id,
        conversationId: convId,
        senderId: message.senderId,
        senderName: message.senderName,
        text: dec.text,
        type: message.type,
        status: 'delivered',
        timestamp: message.timestamp,
        mediaUrl: dec.mediaUrl ?? message.mediaUrl,
        fileName: dec.fileName ?? message.fileName,
        fileSize: dec.fileSize ?? message.fileSize,
        durationSeconds: message.durationSeconds,
        isEncrypted: dec.wasEncrypted,
        replyTo: message.replyToId
          ? {
              id: message.replyToId,
              senderName: 'Mensaje',
              text: dec.replyToText ?? message.replyToText ?? '',
              type: 'text'
            }
          : undefined
      };

      // Append / replace optimistic copy
      setMessages(prev => ({
        ...prev,
        [convId]: [...(prev[convId] || []).filter(m => m.id !== message.id), formattedMsg]
      }));

      // Update conversation last message & unread badge
      setConversations(prev => {
        const exists = prev.some(c => c.id === convId);
        if (exists) {
          return prev.map(c =>
            c.id === convId
              ? {
                  ...c,
                  title: conversation?.title || c.title,
                  avatarUrl: conversation?.avatarUrl || c.avatarUrl,
                  lastMessage: formattedMsg,
                  unreadCount: activeConvIdRef.current === convId ? 0 : (c.unreadCount || 0) + 1
                }
              : c
          );
        } else if (conversation) {
          return [{
            id: conversation.id,
            title: conversation.title,
            isGroup: conversation.type === 'group',
            avatarUrl: conversation.avatarUrl || '/nakeic_logo.jpg',
            unreadCount: message.senderId === currentUser.id ? 0 : 1,
            isPinned: false,
            isMuted: false,
            memberIds: conversation.participantIds,
            lastMessage: formattedMsg
          }, ...prev];
        }
        return prev;
      });

      // Play subtle audio chime if received from someone else
      if (message.senderId !== currentUser.id) {
        try {
          const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.frequency.setValueAtTime(800, ctx.currentTime);
          gain.gain.setValueAtTime(0.08, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
          osc.start();
          osc.stop(ctx.currentTime + 0.2);
        } catch (e) {}

        // Confirm delivery to sender in real time
        realtime.send('chat:delivery_ack', {
          conversationId: message.conversationId,
          messageId: message.id,
          recipientId: currentUser.id
        });
      }
    });

    // 3. New user registered in directory
    const unsubUser = realtime.on('user:new_registered', data => {
      const newUser = data.user;
      if (newUser && newUser.id !== currentUser.id) {
        setAvailableUsers(prev => [...prev.filter(u => u.id !== newUser.id), newUser]);
        setContacts(prev => [
          ...prev.filter(c => c.id !== newUser.id),
          {
            id: newUser.id,
            name: newUser.displayName,
            username: newUser.username,
            phoneNumber: newUser.phoneNumber,
            avatarUrl: newUser.avatarUrl,
            bio: newUser.bio,
            isRegistered: true,
            isOnline: Boolean(newUser.isOnline ?? true),
            lastSeen: newUser.lastSeen || Date.now()
          }
        ]);
      }
    });

    // 3b. User profile updated in real time
    const unsubUserUpdated = realtime.on('user:updated', data => {
      const updatedUser = data?.user;
      if (!updatedUser?.id) return;
      setAvailableUsers(prev => prev.map(u => (u.id === updatedUser.id ? { ...u, ...updatedUser } : u)));
      setContacts(prev =>
        prev.map(c =>
          c.id === updatedUser.id
            ? {
                ...c,
                name: updatedUser.displayName || c.name,
                username: updatedUser.username || c.username,
                avatarUrl: updatedUser.avatarUrl || c.avatarUrl,
                bio: updatedUser.bio ?? c.bio
              }
            : c
        )
      );
    });

    // 4. Presence update
    const unsubPresence = realtime.on('presence:update', data => {
      const { userId, isOnline, lastSeen } = data;
      setAvailableUsers(prev =>
        prev.map(u => (u.id === userId ? { ...u, isOnline, lastSeen: lastSeen ?? u.lastSeen } : u))
      );
      setContacts(prev =>
        prev.map(c => (c.id === userId ? { ...c, isOnline: Boolean(isOnline), lastSeen: lastSeen ?? c.lastSeen } : c))
      );
    });

    // 5. Ephemeral Story / Status updates
    const unsubStatus = realtime.on('status:new', data => {
      const newStatus = data.status;
      if (newStatus) {
        setStatuses(prev => [
          {
            id: newStatus.id,
            userId: newStatus.userId,
            userName: newStatus.userName,
            userAvatar: newStatus.userAvatar,
            mediaUrl: newStatus.mediaUrl,
            textCaption: newStatus.textCaption,
            bgHex: newStatus.bgHex || '#0077B6',
            timestamp: newStatus.timestamp,
            expiresAt: newStatus.expiresAt || newStatus.timestamp + 86400000,
            privacy: newStatus.privacy || 'everyone',
            views: newStatus.views || [],
            reactions: newStatus.reactions || [],
            isViewed: false
          },
          ...prev.filter(s => s.id !== newStatus.id)
        ]);
      }
    });

    const unsubStatusViewed = realtime.on('status:viewed', data => {
      const sid = data?.statusId || data?.id;
      if (!sid) return;
      const mappedViews = Array.isArray(data.views)
        ? data.views.map((v: any) => ({
            userId: v.userId || v.viewerId,
            userName: v.userName || v.viewerName,
            viewedAt: v.viewedAt
          }))
        : undefined;
      setStatuses(prev =>
        prev.map(s =>
          s.id === sid
            ? {
                ...s,
                views: mappedViews || s.views,
                isViewed: mappedViews ? mappedViews.some((v: any) => v.userId === currentUser.id) : s.isViewed
              }
            : s
        )
      );
    });

    const unsubStatusReacted = realtime.on('status:reacted', data => {
      const sid = data?.statusId || data?.id;
      if (!sid) return;
      setStatuses(prev =>
        prev.map(s => (s.id === sid ? { ...s, reactions: data.reactions || s.reactions } : s))
      );
    });

    const unsubStatusDeleted = realtime.on('status:deleted', data => {
      const sid = data?.statusId || data?.id;
      if (!sid) return;
      setStatuses(prev => prev.filter(s => s.id !== sid));
    });

    const unsubLiveNotification = realtime.on('live:creator_went_live', data => {
      const creatorId = data?.creatorId || data?.hostId;
      const creatorName = data?.creatorName || data?.hostName || 'Creador NAKEIC';
      if (data?.roomId && creatorId !== currentUser.id) {
        setLiveToastNotification({
          roomId: data.roomId,
          creatorName,
          title: data.title || 'Transmisión en vivo',
          category: data.category
        });
      }
    });

    // 6. WebRTC: Incoming Call!
    const unsubIncomingCall = realtime.on('webrtc:incoming_call', data => {
      setActiveCall({
        isActive: true,
        isIncoming: true,
        contactName: data.callerName,
        contactAvatar: data.callerAvatar,
        callerId: data.callerId,
        callId: data.callId,
        isVideo: data.isVideo,
        isMuted: false,
        isSpeaker: true,
        isCameraOff: false,
        isFrontCamera: true,
        durationSeconds: 0,
        status: 'ringing',
        offerSdp: data.offerSdp,
        cloudCallId: undefined,
        callerE2eePubKey: data.callerE2eePubKey,
        callerFrameE2ee: data.callerFrameE2ee,
        e2eeEnabled: Boolean(data.callerE2eePubKey),
        e2eeSasCode: undefined
      });

      // Play invented NAKEIC Aurora Halo incoming call chime
      soundEffects.startIncomingCallSound();
    });

    // 6b. WebRTC: Ephemeral ECDH + SAS + AES-256-GCM Frame Encryption ready
    const unsubE2eeReady = realtime.on('webrtc:e2ee_ready', (data: { sasCode?: string; frameMode?: 'aes-gcm-frames' | 'dtls-srtp' }) => {
      setActiveCall(prev => {
        if (!prev.isActive) return prev;
        return {
          ...prev,
          e2eeEnabled: true,
          e2eeSasCode: data?.sasCode || prev.e2eeSasCode,
          e2eeFrameMode: data?.frameMode || prev.e2eeFrameMode
        };
      });
    });

    // 7. WebRTC: Call Accepted by remote peer (move to connecting until ICE reaches connected)
    const unsubCallAccepted = realtime.on('webrtc:call_accepted', () => {
      setActiveCall(prev => ({
        ...prev,
        status: prev.iceState === 'connected' || prev.iceState === 'completed' ? 'connected' : 'connecting'
      }));
    });

    // 7b. WebRTC: ICE connection state tracking
    const unsubIceState = realtime.on('webrtc:ice_state', (data: { state: string }) => {
      const state = data?.state as ActiveCallState['iceState'];
      setActiveCall(prev => {
        if (!prev.isActive) return prev;
        if (state === 'connected' || state === 'completed') {
          if (!callTimerRef.current) {
            callTimerRef.current = setInterval(() => {
              setActiveCall(p => ({ ...p, durationSeconds: p.durationSeconds + 1 }));
            }, 1000);
          }
          return { ...prev, status: 'connected', iceState: state };
        }
        if (state === 'failed') {
          return { ...prev, iceState: state, errorMessage: 'No se pudo establecer conexión P2P/TURN. Verifica tu red.' };
        }
        return { ...prev, iceState: state };
      });
    });

    const unsubCallError = realtime.on('webrtc:call_error', (data: { message: string }) => {
      setActiveCall(prev => ({
        ...prev,
        errorMessage: data?.message || 'Error en hardware de audio/video'
      }));
    });

    // 8. WebRTC: Remote Stream track received
    const unsubRemoteStream = realtime.on('webrtc:remote_stream', data => {
      setRemoteStream(data.stream);
      setActiveCall(prev => {
        if (!prev.isActive) return prev;
        if (!callTimerRef.current) {
          callTimerRef.current = setInterval(() => {
            setActiveCall(p => ({ ...p, durationSeconds: p.durationSeconds + 1 }));
          }, 1000);
        }
        return { ...prev, status: 'connected' };
      });
    });

    // 9. WebRTC: Call Ended
    const unsubCallEnded = realtime.on('webrtc:call_ended', () => {
      if (activeCallRef.current.isActive) {
        soundEffects.playCallEnded();
      }
      if (callTimerRef.current) {
        clearInterval(callTimerRef.current);
        callTimerRef.current = null;
      }
      setLocalStream(null);
      setRemoteStream(null);
      setActiveCall(prev => ({
        ...prev,
        isActive: false,
        status: 'ended',
        cloudCallId: undefined,
        errorMessage: undefined,
        e2eeEnabled: undefined,
        e2eeSasCode: undefined,
        e2eeFrameMode: undefined,
        callerE2eePubKey: undefined,
        callerFrameE2ee: undefined
      }));
    });

    // 10. Message Deleted Real-time Sync (For Everyone)
    const unsubMsgDeleted = realtime.on('chat:message_deleted', data => {
      const { conversationId, messageId } = data;
      setMessages(prev => ({
        ...prev,
        [conversationId]: (prev[conversationId] || []).map(m =>
          m.id === messageId
            ? {
                ...m,
                isDeletedForEveryone: true,
                text: 'Este mensaje fue eliminado.',
                mediaUrl: undefined,
                poll: undefined,
                location: undefined,
                contact: undefined
              }
            : m
        )
      }));

      setConversations(prev =>
        prev.map(c =>
          c.id === conversationId && c.lastMessage && c.lastMessage.id === messageId
            ? {
                ...c,
                lastMessage: {
                  ...c.lastMessage,
                  isDeletedForEveryone: true,
                  text: 'Este mensaje fue eliminado.'
                }
              }
            : c
        )
      );
    });

    // 11. Message Deleted For Me Sync
    const unsubMsgDeletedForMe = realtime.on('chat:message_deleted_for_me', data => {
      const { conversationId, messageId } = data;
      setMessages(prev => ({
        ...prev,
        [conversationId]: (prev[conversationId] || []).filter(m => m.id !== messageId)
      }));
    });

    // 11b. Message Deleted Permanently Sync
    const unsubMsgDeletedPermanent = realtime.on('chat:message_deleted_permanent', data => {
      const { conversationId, messageId } = data;
      setMessages(prev => ({
        ...prev,
        [conversationId]: (prev[conversationId] || []).filter(m => m.id !== messageId)
      }));
    });

    // 11c. Message Delivered Status Confirmation
    const unsubMsgDelivered = realtime.on('chat:message_delivered', data => {
      const { conversationId, messageId } = data;
      setMessages(prev => ({
        ...prev,
        [conversationId]: (prev[conversationId] || []).map(m =>
          m.id === messageId ? { ...m, status: 'delivered' } : m
        )
      }));
    });

    // 11d. Offline Messages Sync upon reconnection
    const unsubOfflineSync = realtime.on('chat:offline_sync', async data => {
      const { messages: rawMsgs } = data;
      if (Array.isArray(rawMsgs)) {
        const token = safeStorageGet('nakeic_auth_token') || undefined;
        const identity = await ensureClientE2eeIdentity(
          currentUserRef.current.id,
          token,
          auth.currentUser?.uid || currentUserRef.current.firebaseUid
        );
        for (const msg of rawMsgs) {
          const peerJwk = await resolvePeerPublicJwk(msg.conversationId);
          const dec = await decryptChatMessageE2ee({
            conversationId: msg.conversationId,
            rawText: msg.text || '',
            localPrivateJwk: identity?.privateJwk,
            localPublicJwk: identity?.publicJwk,
            peerPublicJwk: peerJwk
          });
          const hydrated: Message = {
            ...msg,
            text: dec.text,
            mediaUrl: dec.mediaUrl ?? msg.mediaUrl,
            fileName: dec.fileName ?? msg.fileName,
            fileSize: dec.fileSize ?? msg.fileSize,
            isEncrypted: dec.wasEncrypted
          };
          setMessages(prev => {
            const list = prev[msg.conversationId] || [];
            if (!list.some(m => m.id === msg.id)) {
              return { ...prev, [msg.conversationId]: [...list, hydrated] };
            }
            return prev;
          });
        }
      }
    });

    // 12. Message Edited Real-time Sync
    const unsubMsgEdited = realtime.on('chat:message_edited', async data => {
      const { conversationId, messageId, newText, editedAt } = data;
      let resolvedText = newText;
      if (isE2eeEnvelope(newText)) {
        const token = safeStorageGet('nakeic_auth_token') || undefined;
        const identity = await ensureClientE2eeIdentity(
          currentUserRef.current.id,
          token,
          auth.currentUser?.uid || currentUserRef.current.firebaseUid
        );
        const peerJwk = await resolvePeerPublicJwk(conversationId);
        const dec = await decryptChatMessageE2ee({
          conversationId,
          rawText: newText,
          localPrivateJwk: identity?.privateJwk,
          localPublicJwk: identity?.publicJwk,
          peerPublicJwk: peerJwk
        });
        resolvedText = dec.text;
      }

      setMessages(prev => ({
        ...prev,
        [conversationId]: (prev[conversationId] || []).map(m =>
          m.id === messageId
            ? { ...m, text: resolvedText, isEdited: true, editedAt }
            : m
        )
      }));

      setConversations(prev =>
        prev.map(c =>
          c.id === conversationId && c.lastMessage && c.lastMessage.id === messageId
            ? {
                ...c,
                lastMessage: {
                  ...c.lastMessage,
                  text: resolvedText,
                  isEdited: true
                }
              }
            : c
        )
      );
    });

    // 13. Reaction Real-time Sync
    const unsubReaction = realtime.on('chat:reaction_updated', data => {
      const { conversationId, messageId, reactions } = data;
      setMessages(prev => ({
        ...prev,
        [conversationId]: (prev[conversationId] || []).map(m =>
          m.id === messageId ? { ...m, reactions } : m
        )
      }));
    });

    // 13.1 Poll Vote Real-time Sync
    const unsubPollVoted = realtime.on('chat:poll_voted', data => {
      const { conversationId, messageId, poll } = data;
      setMessages(prev => ({
        ...prev,
        [conversationId]: (prev[conversationId] || []).map(m =>
          m.id === messageId ? { ...m, poll } : m
        )
      }));
    });

    // 14. Message Pinned Real-time Sync
    const unsubPinned = realtime.on('chat:pinned_updated', data => {
      const { conversationId, messageId, isPinned } = data;
      setMessages(prev => ({
        ...prev,
        [conversationId]: (prev[conversationId] || []).map(m =>
          m.id === messageId ? { ...m, isPinned } : m
        )
      }));
    });

    // 15. Conversation Action Sync
    const unsubConvUpdated = realtime.on('chat:conversation_updated', data => {
      const { conversation } = data;
      if (conversation) {
        setConversations(prev =>
          prev.map(c => (c.id === conversation.id ? { ...c, ...conversation } : c))
        );
      }
    });

    // 16. Group Action Sync
    const unsubGroupUpdated = realtime.on('group:updated', data => {
      const { conversation } = data;
      if (conversation) {
        setConversations(prev =>
          prev.map(c =>
            c.id === conversation.id
              ? {
                  ...c,
                  title: conversation.title || c.title,
                  avatarUrl: conversation.avatarUrl || c.avatarUrl,
                  memberIds: conversation.participantIds || c.memberIds,
                  adminIds: conversation.adminIds || c.adminIds,
                  onlyAdminsCanSend: conversation.onlyAdminsCanSend,
                  onlyAdminsCanEditInfo: conversation.onlyAdminsCanEditInfo
                }
              : c
          )
        );
      }
    });

    return () => {
      cleanupCloudListeners();
      unsubFirebaseSync();
      unsubLiveRooms();
      unsubLiveStats();
      unsubAuthErr();
      unsubConn();
      unsubConvCreated();
      unsubMsg();
      unsubUser();
      unsubUserUpdated();
      unsubPresence();
      unsubStatus();
      unsubStatusViewed();
      unsubStatusReacted();
      unsubStatusDeleted();
      unsubLiveNotification();
      unsubIncomingCall();
      unsubE2eeReady();
      unsubCallAccepted();
      unsubIceState();
      unsubCallError();
      unsubRemoteStream();
      unsubCallEnded();
      unsubMsgDeleted();
      unsubMsgDeletedForMe();
      unsubMsgDeletedPermanent();
      unsubMsgDelivered();
      unsubOfflineSync();
      unsubMsgEdited();
      unsubReaction();
      unsubPollVoted();
      unsubPinned();
      unsubConvUpdated();
      unsubGroupUpdated();
    };
  }, [currentUser.id, currentUser.displayName, currentUser.avatarUrl, isAuthenticated]);

  // Real Send Message via Firestore Cloud (dm_) or WebSockets (groups/channels) with E2EE AES-256-GCM
  const sendMessage = async (
    conversationId: string,
    text: string,
    type: MessageType = 'text',
    attachment?: Partial<Message>
  ) => {
    const msgId = `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const conv = conversationsRef.current.find(c => c.id === conversationId);
    const shouldTryE2ee = conversationId.startsWith('dm_') || Boolean(conv && !conv.isGroup && !conv.isChannel);

    let wireText = text;
    let encryptedPreview: string | undefined;
    let isE2eeProtected = false;
    let wireMediaUrl = attachment?.mediaUrl;
    let wireFileName = attachment?.fileName;
    let wireFileSize = attachment?.fileSize;
    let wireReplyToText = attachment?.replyTo?.text;

    const optimisticMsg: Message = {
      id: msgId,
      conversationId,
      senderId: currentUser.id,
      senderName: currentUser.displayName,
      text,
      type,
      status: isOffline ? 'sending' : 'sent',
      timestamp: Date.now(),
      isEncrypted: shouldTryE2ee,
      ...attachment
    };

    setMessages(prev => ({
      ...prev,
      [conversationId]: [...(prev[conversationId] || []), optimisticMsg]
    }));

    setConversations(prev =>
      prev.map(c =>
        c.id === conversationId ? { ...c, lastMessage: optimisticMsg } : c
      )
    );

    if (shouldTryE2ee) {
      const token = safeStorageGet('nakeic_auth_token') || undefined;
      const myFbUid = auth.currentUser?.uid || currentUserRef.current.firebaseUid;
      const identity = await ensureClientE2eeIdentity(currentUserRef.current.id, token, myFbUid);
      const peerJwk = await resolvePeerPublicJwk(conversationId);

      if (identity && peerJwk) {
        const isCloudDm = conversationId.startsWith('dm_');
        const canInlineMedia = !attachment?.mediaUrl || (isCloudDm ? attachment.mediaUrl.length <= 3500 : attachment.mediaUrl.length <= 60000);
        try {
          const encrypted = await encryptChatMessageE2ee({
            conversationId,
            localPrivateJwk: identity.privateJwk,
            localPublicJwk: identity.publicJwk,
            peerPublicJwk: peerJwk,
            payload: {
              text,
              mediaUrl: canInlineMedia ? attachment?.mediaUrl : undefined,
              fileName: attachment?.fileName,
              fileSize: attachment?.fileSize,
              replyToText: attachment?.replyTo?.text
            }
          });
          if (!isCloudDm || encrypted.envelope.length <= 8192) {
            wireText = encrypted.envelope;
            encryptedPreview = encrypted.encryptedPreview;
            isE2eeProtected = true;
            if (canInlineMedia) wireMediaUrl = undefined;
            wireFileName = undefined;
            wireFileSize = undefined;
            wireReplyToText = undefined;
          }
        } catch (err) {
          console.warn('[NAKEIC E2EE] Fallback send notice:', err);
        }
      }
    }

    if (!isE2eeProtected) {
      setMessages(prev => ({
        ...prev,
        [conversationId]: (prev[conversationId] || []).map(m =>
          m.id === msgId ? { ...m, isEncrypted: false } : m
        )
      }));
    }

    if (conversationId.startsWith('dm_')) {
      await sendFirestoreDirectMessage(conversationId, {
        messageId: msgId,
        senderName: currentUser.displayName,
        type,
        text: wireText,
        previewText: encryptedPreview,
        mediaUrl: wireMediaUrl,
        fileName: wireFileName,
        fileSize: wireFileSize,
        durationSeconds: attachment?.durationSeconds,
        replyToId: attachment?.replyTo?.id,
        replyToText: wireReplyToText
      });
      return;
    }

    if (isOffline) {
      // Enqueue to outbox for automatic sync upon reconnection
      offlineQueueRef.current.push({
        conversationId,
        text: wireText,
        type,
        attachment: {
          ...attachment,
          mediaUrl: wireMediaUrl,
          fileName: wireFileName,
          fileSize: wireFileSize
        }
      });
    } else {
      realtime.send('chat:send_message', {
        id: msgId,
        conversationId,
        senderId: currentUser.id,
        text: wireText,
        encryptedPreview,
        messageType: type,
        mediaUrl: wireMediaUrl,
        fileName: wireFileName,
        fileSize: wireFileSize,
        durationSeconds: attachment?.durationSeconds,
        waveform: attachment?.waveform,
        location: attachment?.location,
        contact: attachment?.contact,
        poll: attachment?.poll,
        productCard: attachment?.productCard,
        isSilent: attachment?.isSilent,
        isScheduled: attachment?.isScheduled,
        scheduledTime: attachment?.scheduledTime,
        viewsCount: attachment?.viewsCount,
        replyToId: attachment?.replyTo?.id,
        replyToText: wireReplyToText
      });
    }
  };

  // Reactions, deletes and pins
  const addReaction = (conversationId: string, messageId: string, emoji: string) => {
    setMessages(prev => ({
      ...prev,
      [conversationId]: (prev[conversationId] || []).map(m => {
        if (m.id !== messageId) return m;
        const currentReactions = { ...(m.reactions || {}) };
        const existingUsers = currentReactions[emoji] || [];
        if (existingUsers.includes(currentUser.id)) {
          const filtered = existingUsers.filter(uid => uid !== currentUser.id);
          if (filtered.length === 0) delete currentReactions[emoji];
          else currentReactions[emoji] = filtered;
        } else {
          currentReactions[emoji] = [...existingUsers, currentUser.id];
        }
        return { ...m, reactions: currentReactions };
      })
    }));

    realtime.send('chat:reaction', {
      conversationId,
      messageId,
      userId: currentUser.id,
      emoji
    });
  };

  const deleteMessage = (conversationId: string, messageId: string) => {
    setMessages(prev => {
      const remaining = (prev[conversationId] || []).filter(m => m.id !== messageId);
      const last = remaining.length > 0 ? remaining[remaining.length - 1] : undefined;
      setConversations(cPrev =>
        cPrev.map(c =>
          c.id === conversationId
            ? { ...c, lastMessage: last }
            : c
        )
      );
      return {
        ...prev,
        [conversationId]: remaining
      };
    });

    realtime.send('chat:delete_message', {
      conversationId,
      messageId,
      userId: currentUser.id,
      deleteType: 'for_me'
    });

    fetch('/api/messages/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        conversationId,
        messageId,
        userId: currentUser.id,
        deleteType: 'for_me'
      })
    }).catch(() => {});
  };

  const deleteMessageForEveryone = (conversationId: string, messageId: string) => {
    setMessages(prev => {
      const updatedList = (prev[conversationId] || []).map(m =>
        m.id === messageId
          ? {
              ...m,
              isDeletedForEveryone: true,
              text: 'Este mensaje fue eliminado.',
              mediaUrl: undefined,
              poll: undefined,
              location: undefined,
              contact: undefined
            }
          : m
      );
      const last = updatedList.length > 0 ? updatedList[updatedList.length - 1] : undefined;
      setConversations(cPrev =>
        cPrev.map(c =>
          c.id === conversationId && c.lastMessage && c.lastMessage.id === messageId
            ? {
                ...c,
                lastMessage: {
                  ...c.lastMessage,
                  isDeletedForEveryone: true,
                  text: 'Este mensaje fue eliminado.'
                }
              }
            : c
        )
      );
      return {
        ...prev,
        [conversationId]: updatedList
      };
    });

    if (conversationId.startsWith('dm_')) {
      softDeleteFirestoreDirectMessage(conversationId, messageId).catch(() => {});
      return;
    }

    realtime.send('chat:delete_message', {
      conversationId,
      messageId,
      userId: currentUser.id,
      deleteType: 'for_everyone'
    });

    fetch('/api/messages/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        conversationId,
        messageId,
        userId: currentUser.id,
        deleteType: 'for_everyone'
      })
    }).catch(() => {});
  };

  const deleteMessagePermanently = (conversationId: string, messageId: string) => {
    setMessages(prev => {
      const remaining = (prev[conversationId] || []).filter(m => m.id !== messageId);
      const last = remaining.length > 0 ? remaining[remaining.length - 1] : undefined;
      setConversations(cPrev =>
        cPrev.map(c =>
          c.id === conversationId
            ? { ...c, lastMessage: last }
            : c
        )
      );
      return {
        ...prev,
        [conversationId]: remaining
      };
    });

    realtime.send('chat:delete_message', {
      conversationId,
      messageId,
      userId: currentUser.id,
      deleteType: 'permanent'
    });

    fetch('/api/messages/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        conversationId,
        messageId,
        userId: currentUser.id,
        deleteType: 'permanent'
      })
    }).catch(() => {});
  };

  const starMessage = (conversationId: string, messageId: string) => {
    let nextStarred = false;
    setMessages(prev => ({
      ...prev,
      [conversationId]: (prev[conversationId] || []).map(m => {
        if (m.id === messageId) {
          nextStarred = !m.isStarred;
          return { ...m, isStarred: nextStarred };
        }
        return m;
      })
    }));

    realtime.send('chat:star_message', {
      conversationId,
      messageId,
      isStarred: nextStarred
    });
  };

  const editMessage = (conversationId: string, messageId: string, newText: string) => {
    setMessages(prev => ({
      ...prev,
      [conversationId]: (prev[conversationId] || []).map(m =>
        m.id === messageId ? { ...m, text: newText, isEdited: true, editedAt: Date.now() } : m
      )
    }));

    (async () => {
      let wireText = newText;
      const conv = conversationsRef.current.find(c => c.id === conversationId);
      const shouldTryE2ee = conversationId.startsWith('dm_') || Boolean(conv && !conv.isGroup && !conv.isChannel);
      if (shouldTryE2ee) {
        const token = safeStorageGet('nakeic_auth_token') || undefined;
        const myFbUid = auth.currentUser?.uid || currentUserRef.current.firebaseUid;
        const identity = await ensureClientE2eeIdentity(currentUserRef.current.id, token, myFbUid);
        const peerJwk = await resolvePeerPublicJwk(conversationId);
        if (identity && peerJwk) {
          const encrypted = await encryptChatMessageE2ee({
            conversationId,
            localPrivateJwk: identity.privateJwk,
            localPublicJwk: identity.publicJwk,
            peerPublicJwk: peerJwk,
            payload: { text: newText }
          });
          if (!conversationId.startsWith('dm_') || encrypted.envelope.length <= 8192) {
            wireText = encrypted.envelope;
          }
        }
      }

      if (conversationId.startsWith('dm_')) {
        editFirestoreDirectMessage(conversationId, messageId, wireText).catch(() => {});
        return;
      }

      realtime.send('chat:edit_message', {
        conversationId,
        messageId,
        userId: currentUser.id,
        newText: wireText
      });
    })().catch(() => {});
  };

  const votePoll = (conversationId: string, messageId: string, optionId: string) => {
    setMessages(prev => ({
      ...prev,
      [conversationId]: (prev[conversationId] || []).map(m => {
        if (m.id !== messageId || !m.poll) return m;
        const currentUserId = currentUser.id;
        const allowsMultiple = m.poll.allowsMultipleAnswers;

        const updatedOptions = m.poll.options.map(opt => {
          const hasVoted = opt.votes.includes(currentUserId);
          if (opt.id === optionId) {
            return {
              ...opt,
              votes: hasVoted
                ? opt.votes.filter(u => u !== currentUserId)
                : [...opt.votes, currentUserId]
            };
          } else if (!allowsMultiple) {
            return {
              ...opt,
              votes: opt.votes.filter(u => u !== currentUserId)
            };
          }
          return opt;
        });

        return {
          ...m,
          poll: {
            ...m.poll,
            options: updatedOptions
          }
        };
      })
    }));

    // Real-time server and peer synchronization
    realtime.send('chat:poll_vote', {
      conversationId,
      messageId,
      optionId,
      userId: currentUser.id
    });
  };

  const openViewOnce = (conversationId: string, messageId: string) => {
    setMessages(prev => ({
      ...prev,
      [conversationId]: (prev[conversationId] || []).map(m =>
        m.id === messageId ? { ...m, isViewedOnce: true } : m
      )
    }));
  };

  const forwardMessage = async (targetConversationId: string, message: Message) => {
    await sendMessage(targetConversationId, message.text || '', message.type, {
      mediaUrl: message.mediaUrl,
      fileName: message.fileName,
      fileSize: message.fileSize,
      durationSeconds: message.durationSeconds
    });
  };

  const toggleFollowChannel = (channelId: string) => {
    setChannels(prev =>
      prev.map(ch =>
        ch.id === channelId ? { ...ch, isFollowing: !ch.isFollowing } : ch
      )
    );
  };

  const pinMessage = (conversationId: string, messageId: string) => {
    let nextPinned = false;
    setMessages(prev => ({
      ...prev,
      [conversationId]: (prev[conversationId] || []).map(m => {
        if (m.id === messageId) {
          nextPinned = !m.isPinned;
          return { ...m, isPinned: nextPinned };
        }
        return m;
      })
    }));

    realtime.send('chat:pin_message', {
      conversationId,
      messageId,
      isPinned: nextPinned
    });
  };

  const setDisappearingTimer = (conversationId: string, seconds: number | null) => {
    setConversations(prev =>
      prev.map(c => (c.id === conversationId ? { ...c, disappearingSeconds: seconds } : c))
    );
    fetch(`/api/conversations/${conversationId}/disappearing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ seconds })
    }).catch(() => {});
  };

  // WhatsApp Conversation Actions (Archive, Pin, Mute, Mark Unread, Clear, Delete)
  const toggleArchiveConversation = (conversationId: string) => {
    setConversations(prev =>
      prev.map(c => {
        if (c.id === conversationId) {
          const nextArchived = !c.isArchived;
          realtime.send('chat:conversation_action', {
            conversationId,
            userId: currentUser.id,
            action: 'archive',
            payload: { isArchived: nextArchived }
          });
          return { ...c, isArchived: nextArchived };
        }
        return c;
      })
    );
  };

  const togglePinConversation = (conversationId: string) => {
    setConversations(prev =>
      prev.map(c => {
        if (c.id === conversationId) {
          const nextPinned = !c.isPinned;
          realtime.send('chat:conversation_action', {
            conversationId,
            userId: currentUser.id,
            action: 'pin',
            payload: { isPinned: nextPinned }
          });
          return { ...c, isPinned: nextPinned };
        }
        return c;
      })
    );
  };

  const toggleMuteConversation = (conversationId: string) => {
    setConversations(prev =>
      prev.map(c => {
        if (c.id === conversationId) {
          const nextMuted = !c.isMuted;
          realtime.send('chat:conversation_action', {
            conversationId,
            userId: currentUser.id,
            action: 'mute',
            payload: { isMuted: nextMuted }
          });
          return { ...c, isMuted: nextMuted };
        }
        return c;
      })
    );
  };

  const toggleMarkUnreadConversation = (conversationId: string) => {
    setConversations(prev =>
      prev.map(c => {
        if (c.id === conversationId) {
          const nextCount = c.unreadCount > 0 ? 0 : 1;
          realtime.send('chat:conversation_action', {
            conversationId,
            userId: currentUser.id,
            action: 'mark_unread'
          });
          return { ...c, unreadCount: nextCount };
        }
        return c;
      })
    );
  };

  const clearConversationMessages = (conversationId: string) => {
    setMessages(prev => ({ ...prev, [conversationId]: [] }));
    setConversations(prev =>
      prev.map(c => (c.id === conversationId ? { ...c, lastMessage: undefined } : c))
    );
    realtime.send('chat:conversation_action', {
      conversationId,
      userId: currentUser.id,
      action: 'clear_messages'
    });
  };

  const deleteConversation = (conversationId: string) => {
    setConversations(prev => prev.filter(c => c.id !== conversationId));
    setMessages(prev => {
      const next = { ...prev };
      delete next[conversationId];
      return next;
    });
    if (activeConversationId === conversationId) {
      setActiveConversationId(null);
    }
    realtime.send('chat:conversation_action', {
      conversationId,
      userId: currentUser.id,
      action: 'delete_conversation'
    });
  };

  // Group Management Real Actions
  const updateGroupInfo = (conversationId: string, newInfo: { title?: string; avatarUrl?: string }) => {
    setConversations(prev =>
      prev.map(c => (c.id === conversationId ? { ...c, ...newInfo } : c))
    );
    realtime.send('group:action', {
      conversationId,
      adminUserId: currentUser.id,
      action: 'update_info',
      newInfo
    });
  };

  const addGroupMember = (conversationId: string, targetUserId: string) => {
    setConversations(prev =>
      prev.map(c => (c.id === conversationId && !c.memberIds.includes(targetUserId) ? { ...c, memberIds: [...c.memberIds, targetUserId] } : c))
    );
    realtime.send('group:action', {
      conversationId,
      adminUserId: currentUser.id,
      action: 'add_member',
      targetUserId
    });
  };

  const removeGroupMember = (conversationId: string, targetUserId: string) => {
    setConversations(prev =>
      prev.map(c => (c.id === conversationId ? { ...c, memberIds: c.memberIds.filter(id => id !== targetUserId), adminIds: c.adminIds?.filter(id => id !== targetUserId) } : c))
    );
    realtime.send('group:action', {
      conversationId,
      adminUserId: currentUser.id,
      action: 'remove_member',
      targetUserId
    });
  };

  const promoteGroupAdmin = (conversationId: string, targetUserId: string) => {
    setConversations(prev =>
      prev.map(c => (c.id === conversationId ? { ...c, adminIds: [...(c.adminIds || []), targetUserId] } : c))
    );
    realtime.send('group:action', {
      conversationId,
      adminUserId: currentUser.id,
      action: 'promote_admin',
      targetUserId
    });
  };

  const demoteGroupAdmin = (conversationId: string, targetUserId: string) => {
    setConversations(prev =>
      prev.map(c => (c.id === conversationId ? { ...c, adminIds: (c.adminIds || []).filter(id => id !== targetUserId) } : c))
    );
    realtime.send('group:action', {
      conversationId,
      adminUserId: currentUser.id,
      action: 'demote_admin',
      targetUserId
    });
  };

  const updateGroupPermissions = (conversationId: string, permissions: { onlyAdminsCanSend?: boolean; onlyAdminsCanEditInfo?: boolean }) => {
    setConversations(prev =>
      prev.map(c => (c.id === conversationId ? { ...c, ...permissions } : c))
    );
    realtime.send('group:action', {
      conversationId,
      adminUserId: currentUser.id,
      action: 'update_permissions',
      permissions
    });
  };

  // Real Conversation Creation (Cloud Firestore for Firebase peers across devices, Express for local)
  const createConversation = async (contact: Contact): Promise<string> => {
    const peerFirebaseUid = contact.firebaseUid || (contact.id.startsWith('fs_') ? contact.id.slice(3) : undefined);
    const myFirebaseUid = auth.currentUser?.uid || currentUser.firebaseUid;

    if (peerFirebaseUid && myFirebaseUid && peerFirebaseUid !== myFirebaseUid && auth.currentUser?.emailVerified) {
      const chat = await ensureFirestoreDirectChat(
        {
          uid: myFirebaseUid,
          displayName: currentUser.displayName,
          avatarUrl: currentUser.avatarUrl
        },
        {
          uid: peerFirebaseUid,
          displayName: contact.name,
          avatarUrl: contact.avatarUrl
        }
      );
      setActiveConversationId(chat.chatId);
      return chat.chatId;
    }

    if (contact.id.startsWith('fs_')) {
      throw new Error('Inicia sesión con Google para chatear en la nube entre dispositivos.');
    }

    const res = await fetch('/api/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        creatorId: currentUser.id,
        type: 'direct',
        participantIds: [currentUser.id, contact.id],
        title: contact.name,
        avatarUrl: contact.avatarUrl
      })
    });
    const conv = await res.json().catch(() => ({}));
    if (!res.ok || !conv.id) {
      throw new Error(conv.error || 'No se pudo crear la conversación en el servidor.');
    }
    setActiveConversationId(conv.id);
    fetchInitialData(currentUser.id);
    return conv.id;
  };

  // Real Group Creation
  const createGroup = async (title: string, memberIds: string[], avatarUrl?: string): Promise<string> => {
    const res = await fetch('/api/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        creatorId: currentUser.id,
        type: 'group',
        title,
        participantIds: [currentUser.id, ...memberIds],
        avatarUrl
      })
    });
    const conv = await res.json().catch(() => ({}));
    if (!res.ok || !conv.id) {
      throw new Error(conv.error || 'No se pudo crear el grupo en el servidor.');
    }
    setActiveConversationId(conv.id);
    fetchInitialData(currentUser.id);
    return conv.id;
  };

  // Real WebRTC Calling implementation (Cross-device Cloud Firestore + Local WebSocket)
  const startCall = async (contactName: string, contactAvatar: string, isVideo: boolean, targetUserId?: string) => {
    let resolvedTargetId = targetUserId;
    if (!resolvedTargetId) {
      const found = contacts.find(c => c.name === contactName);
      if (found) resolvedTargetId = found.id;
      else if (activeConversationId) {
        const conv = conversations.find(c => c.id === activeConversationId);
        resolvedTargetId = conv?.memberIds.find(id => id !== currentUser.id);
      }
    }

    const matchedContact = contacts.find(c => c.id === resolvedTargetId || c.name === contactName);
    let targetFirebaseUid = matchedContact?.firebaseUid || (resolvedTargetId?.startsWith('fs_') ? resolvedTargetId.slice(3) : undefined);

    if (!targetFirebaseUid && activeConversationId?.startsWith('dm_')) {
      const myUid = auth.currentUser?.uid || currentUser.firebaseUid;
      const cloudChat = cloudDirectChatsRef.current.find(c => c.chatId === activeConversationId);
      if (cloudChat && myUid) {
        targetFirebaseUid = cloudChat.uidA === myUid ? cloudChat.uidB : cloudChat.uidA;
      }
    }

    soundEffects.unlock();
    soundEffects.startOutgoingCallSound();

    setActiveCall({
      isActive: true,
      isIncoming: false,
      contactName,
      contactAvatar,
      isVideo,
      isMuted: false,
      isSpeaker: true,
      isCameraOff: false,
      isFrontCamera: true,
      durationSeconds: 0,
      status: 'ringing',
      iceState: 'checking',
      targetUserId: resolvedTargetId
    });

    const canUseCloudCall = Boolean(
      targetFirebaseUid &&
      auth.currentUser?.emailVerified &&
      targetFirebaseUid !== auth.currentUser?.uid
    );

    if (canUseCloudCall && targetFirebaseUid) {
      try {
        const { stream, callId } = await realtime.startFirestoreCall({
          calleeUid: targetFirebaseUid,
          callerName: currentUser.displayName,
          callerAvatar: currentUser.avatarUrl,
          calleeName: contactName,
          isVideo
        });
        setLocalStream(stream);
        setActiveCall(prev => ({ ...prev, cloudCallId: callId }));
      } catch (err: any) {
        setActiveCall(prev => ({
          ...prev,
          errorMessage: err?.message || 'Se requiere acceso real a micrófono/cámara.'
        }));
      }
      return;
    }

    if (resolvedTargetId && !resolvedTargetId.startsWith('fs_')) {
      try {
        await realtime.refreshIceServers();
        const stream = await realtime.startCall(
          resolvedTargetId,
          { id: currentUser.id, displayName: currentUser.displayName, avatarUrl: currentUser.avatarUrl },
          isVideo
        );
        setLocalStream(stream);
      } catch (err: any) {
        setActiveCall(prev => ({
          ...prev,
          errorMessage: err?.message || 'Se requiere acceso real a micrófono/cámara.'
        }));
      }
    }
  };

  const startGroupCall = async (conversationId: string, isVideo: boolean) => {
    const conv = conversations.find(c => c.id === conversationId);
    if (!conv) return;

    soundEffects.unlock();
    soundEffects.startOutgoingCallSound();

    setActiveCall({
      isActive: true,
      isIncoming: false,
      isGroupCall: true,
      groupTitle: conv.title,
      contactName: conv.title,
      contactAvatar: conv.avatarUrl,
      isVideo,
      isMuted: false,
      isSpeaker: true,
      isCameraOff: false,
      isFrontCamera: true,
      durationSeconds: 0,
      status: 'connecting',
      iceState: 'checking'
    });

    // Notify group members
    realtime.send('webrtc:group_join', {
      conversationId,
      user: { id: currentUser.id, name: currentUser.displayName, avatar: currentUser.avatarUrl }
    });

    // Acquire local media honestly
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: isVideo });
      setLocalStream(stream);
      setActiveCall(prev => ({ ...prev, status: 'connected' }));
      if (callTimerRef.current) clearInterval(callTimerRef.current);
      callTimerRef.current = setInterval(() => {
        setActiveCall(p => ({ ...p, durationSeconds: p.durationSeconds + 1 }));
      }, 1000);
    } catch (e: any) {
      setActiveCall(prev => ({
        ...prev,
        errorMessage: e?.message || 'No se detectó micrófono/cámara o el permiso fue denegado.'
      }));
    }
  };

  const acceptCall = async () => {
    if (!activeCall.offerSdp || (!activeCall.callerId && !activeCall.cloudCallId)) return;
    soundEffects.stopCallSounds();

    setActiveCall(prev => ({
      ...prev,
      isIncoming: false,
      status: 'connecting',
      iceState: 'checking',
      durationSeconds: 0
    }));

    try {
      if (activeCall.cloudCallId) {
        const stream = await realtime.acceptFirestoreIncomingCall({
          callId: activeCall.cloudCallId,
          offerSdp: activeCall.offerSdp,
          isVideo: activeCall.isVideo,
          callerE2eePubKey: activeCall.callerE2eePubKey,
          callerFrameE2ee: activeCall.callerFrameE2ee
        });
        setLocalStream(stream);
      } else if (activeCall.callerId) {
        await realtime.refreshIceServers();
        const stream = await realtime.acceptIncomingCall({
          callId: activeCall.callId,
          callerId: activeCall.callerId,
          offerSdp: activeCall.offerSdp,
          isVideo: activeCall.isVideo,
          callerE2eePubKey: activeCall.callerE2eePubKey,
          callerFrameE2ee: activeCall.callerFrameE2ee
        });
        setLocalStream(stream);
      }
    } catch (err: any) {
      setActiveCall(prev => ({
        ...prev,
        errorMessage: err?.message || 'No se pudo acceder al micrófono/cámara.'
      }));
    }
  };

  const rejectCall = () => {
    soundEffects.playCallEnded();
    if (activeCall.cloudCallId || activeCall.callerId) {
      realtime.rejectCall(activeCall.callerId || '', activeCall.cloudCallId);
    }
    if (callTimerRef.current) {
      clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }
    setLocalStream(null);
    setRemoteStream(null);
    setActiveCall(prev => ({
      ...prev,
      isActive: false,
      status: 'ended',
      errorMessage: undefined,
      cloudCallId: undefined,
      e2eeEnabled: undefined,
      e2eeSasCode: undefined,
      e2eeFrameMode: undefined,
      callerE2eePubKey: undefined,
      callerFrameE2ee: undefined
    }));
  };

  const endCall = () => {
    soundEffects.playCallEnded();
    realtime.endCall();
    if (callTimerRef.current) {
      clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }

    // Save call record to history
    setCalls(prev => [
      {
        id: 'call_' + Date.now(),
        contactId: activeCall.targetUserId || activeCall.callerId || 'unknown',
        contactName: activeCall.contactName,
        contactAvatar: activeCall.contactAvatar,
        isVideo: activeCall.isVideo,
        direction: activeCall.isIncoming ? 'incoming' : 'outgoing',
        timestamp: Date.now(),
        durationSeconds: activeCall.durationSeconds
      },
      ...prev
    ]);

    setLocalStream(null);
    setRemoteStream(null);
    setActiveCall(prev => ({
      ...prev,
      isActive: false,
      status: 'ended',
      errorMessage: undefined,
      cloudCallId: undefined,
      e2eeEnabled: undefined,
      e2eeSasCode: undefined,
      e2eeFrameMode: undefined,
      callerE2eePubKey: undefined,
      callerFrameE2ee: undefined
    }));
  };

  const toggleMute = () => {
    setActiveCall(prev => {
      const nextMuted = !prev.isMuted;
      if (localStream) {
        localStream.getAudioTracks().forEach(t => { t.enabled = !nextMuted; });
      }
      return { ...prev, isMuted: nextMuted };
    });
  };

  const toggleSpeaker = () => {
    setActiveCall(prev => ({ ...prev, isSpeaker: !prev.isSpeaker }));
  };

  const toggleCamera = () => {
    setActiveCall(prev => {
      const nextOff = !prev.isCameraOff;
      if (localStream) {
        localStream.getVideoTracks().forEach(t => { t.enabled = !nextOff; });
      }
      return { ...prev, isCameraOff: nextOff };
    });
  };

  const switchCamera = () => {
    setActiveCall(prev => ({ ...prev, isFrontCamera: !prev.isFrontCamera }));
  };

  // Real Ephemeral Story / Status creation & interactions
  const addStatus = async (
    caption: string,
    mediaUrl?: string,
    bgHex?: string,
    privacy: 'everyone' | 'contacts' | 'nobody' = 'everyone'
  ) => {
    try {
      const res = await fetch('/api/statuses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          textCaption: caption,
          mediaUrl,
          bgHex: bgHex || '#0077B6',
          privacy
        })
      });
      if (res.ok) {
        const created = await res.json();
        setStatuses(prev => [
          {
            ...created,
            expiresAt: created.expiresAt || created.timestamp + 86400000,
            views: created.views || [],
            reactions: created.reactions || [],
            isViewed: true
          },
          ...prev.filter(s => s.id !== created.id)
        ]);
        return;
      }
    } catch (_) {}

    realtime.send('status:publish', {
      userId: currentUser.id,
      textCaption: caption,
      mediaUrl,
      bgHex: bgHex || '#0077B6',
      privacy
    });
  };

  const viewStatus = async (statusId: string) => {
    setStatuses(prev => prev.map(s => (s.id === statusId ? { ...s, isViewed: true } : s)));
    try {
      const res = await fetch(`/api/statuses/${statusId}/view`, {
        method: 'POST',
        headers: { ...getAuthHeaders() }
      });
      if (res.ok) {
        const updated = await res.json();
        if (updated?.status) {
          setStatuses(prev => prev.map(s => (s.id === statusId ? { ...s, views: updated.status.views || s.views, isViewed: true } : s)));
        }
      }
    } catch (_) {}
  };

  const reactToStatus = async (statusId: string, emoji: string) => {
    try {
      const res = await fetch(`/api/statuses/${statusId}/react`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ emoji })
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.status) {
          setStatuses(prev => prev.map(s => (s.id === statusId ? { ...s, reactions: data.status.reactions } : s)));
        }
      }
    } catch (_) {}
  };

  const deleteStatus = async (statusId: string) => {
    setStatuses(prev => prev.filter(s => s.id !== statusId));
    try {
      await fetch(`/api/statuses/${statusId}`, {
        method: 'DELETE',
        headers: { ...getAuthHeaders() }
      });
    } catch (_) {}
  };

  const clearVoiceError = () => setVoiceError(null);

  // Real Voice Recording with MediaRecorder
  const startVoiceRecording = async () => {
    setVoiceError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        setRecordedAudioBlob(audioBlob);
        stream.getTracks().forEach(t => t.stop());
      };

      mediaRecorder.start(100);
      setIsRecordingVoice(true);
      setRecordingDuration(0);

      // Waveform generator
      setRecordedWaveform([30, 60, 45, 80, 55, 90, 40, 70, 85, 30, 50, 75, 95]);

      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      recordTimerRef.current = setInterval(() => {
        setRecordingDuration(prev => prev + 1);
        setRecordedWaveform(prev => [...prev.slice(1), Math.floor(Math.random() * 70) + 30]);
      }, 1000);
    } catch (err: any) {
      setVoiceError(err?.message || 'Permiso de micrófono requerido para grabar notas de voz.');
    }
  };

  const pauseVoiceRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.pause();
      setIsRecordingPaused(true);
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    }
  };

  const resumeVoiceRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'paused') {
      mediaRecorderRef.current.resume();
      setIsRecordingPaused(false);
      recordTimerRef.current = setInterval(() => {
        setRecordingDuration(prev => prev + 1);
        setRecordedWaveform(prev => [...prev.slice(1), Math.floor(Math.random() * 70) + 30]);
      }, 1000);
    }
  };

  const stopVoiceRecording = () => {
    if (mediaRecorderRef.current && (mediaRecorderRef.current.state === 'recording' || mediaRecorderRef.current.state === 'paused')) {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingVoice(false);
    setIsRecordingPaused(false);
    setIsRecordingLocked(false);
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);
  };

  const cancelVoiceRecording = () => {
    if (mediaRecorderRef.current && (mediaRecorderRef.current.state === 'recording' || mediaRecorderRef.current.state === 'paused')) {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingVoice(false);
    setIsRecordingPaused(false);
    setIsRecordingLocked(false);
    setRecordedAudioBlob(null);
    setRecordingDuration(0);
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);
  };

  const sendVoiceRecording = async (conversationId: string) => {
    stopVoiceRecording();
    const duration = recordingDuration || 2;

    // Convert blob to Base64 data URL if real blob exists
    let audioUrl: string | undefined = undefined;
    if (recordedAudioBlob) {
      audioUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.readAsDataURL(recordedAudioBlob);
      });
    }

    await sendMessage(conversationId, 'Nota de voz', 'voice', {
      durationSeconds: duration,
      waveform: recordedWaveform,
      mediaUrl: audioUrl
    });

    setRecordedAudioBlob(null);
    setRecordingDuration(0);
  };

  return (
    <AppContext.Provider
      value={{
        theme,
        setTheme,
        updateThemeColors,
        presetThemes: PRESET_THEMES,
        isAuthenticated,
        currentUser,
        updateCurrentUser,
        applyAuthenticatedSession,
        logoutSession,
        registerOrSwitchUser,
        availableUsers,
        refreshContacts,
        activeLiveRooms,
        pendingLiveNav,
        openLiveRoom,
        clearPendingLiveNav,
        liveToastNotification,
        dismissLiveToast,
        activeTab,
        setActiveTab,
        activeConversationId,
        setActiveConversationId,
        isLiveFeedOpen,
        setIsLiveFeedOpen,
        viewingStatus,
        setViewingStatus,
        isCameraOpen,
        setIsCameraOpen,
        isNewChatModalOpen,
        setIsNewChatModalOpen,
        isNewGroupModalOpen,
        setIsNewGroupModalOpen,
        conversations,
        messages,
        sendMessage,
        addReaction,
        deleteMessage,
        deleteMessageForEveryone,
        deleteMessagePermanently,
        starMessage,
        editMessage,
        votePoll,
        openViewOnce,
        forwardMessage,
        channels,
        toggleFollowChannel,
        pinMessage,
        setDisappearingTimer,
        createConversation,
        createGroup,
        toggleArchiveConversation,
        togglePinConversation,
        toggleMuteConversation,
        toggleMarkUnreadConversation,
        clearConversationMessages,
        deleteConversation,
        updateGroupInfo,
        addGroupMember,
        removeGroupMember,
        promoteGroupAdmin,
        demoteGroupAdmin,
        updateGroupPermissions,
        calls,
        activeCall,
        localStream,
        remoteStream,
        startCall,
        startGroupCall,
        acceptCall,
        rejectCall,
        endCall,
        toggleMute,
        toggleSpeaker,
        toggleCamera,
        switchCamera,
        statuses,
        addStatus,
        viewStatus,
        reactToStatus,
        deleteStatus,
        contacts,
        isOffline,
        setIsOffline,
        isConnectedToServer,
        isRecordingVoice,
        isRecordingPaused,
        isRecordingLocked,
        recordingDuration,
        recordedAudioBlob,
        recordedWaveform,
        voiceError,
        clearVoiceError,
        startVoiceRecording,
        pauseVoiceRecording,
        resumeVoiceRecording,
        setIsRecordingLocked,
        stopVoiceRecording,
        cancelVoiceRecording,
        sendVoiceRecording
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
