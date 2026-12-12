import React, { useState, useEffect } from 'react';
import {
  Search,
  Plus,
  Check,
  CheckCheck,
  Clock,
  ShieldCheck,
  Pin,
  VolumeX,
  Volume2,
  MessageSquarePlus,
  Archive,
  ArchiveRestore,
  Trash2,
  Eraser,
  Mail,
  MailCheck,
  MoreVertical,
  X,
  Briefcase,
  Store,
  Bookmark,
  Radio,
  Tag,
  CheckCircle2,
  Sparkles,
  Video,
  Flame,
  Coins,
  Users
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Conversation, EngagementProfile } from '../../types';
import { BUSINESS_LABELS } from '../../data/appConfig';
import { BusinessHubModal } from '../modals/BusinessHubModal';
import { PulsoModal } from '../modals/PulsoModal';
import { LiveFeedView } from '../live/LiveFeedView';
import { Avatar } from '../common/Avatar';
import { soundEffects } from '../../services/soundEffects';

type ChatFolder = 'all' | 'unread' | 'business' | 'groups' | 'live' | 'channels' | 'saved' | 'vip' | 'archived';

interface ChatsTabProps {
  isDesktopSidebar?: boolean;
}

export const ChatsTab: React.FC<ChatsTabProps> = ({ isDesktopSidebar = false }) => {
  const {
    conversations,
    contacts,
    statuses,
    activeLiveRooms,
    pendingLiveNav,
    clearPendingLiveNav,
    theme,
    currentUser,
    setActiveTab,
    activeConversationId,
    setActiveConversationId,
    setIsLiveFeedOpen,
    createConversation,
    sendMessage,
    setIsNewChatModalOpen,
    setIsNewGroupModalOpen,
    toggleArchiveConversation,
    togglePinConversation,
    toggleMuteConversation,
    toggleMarkUnreadConversation,
    clearConversationMessages,
    deleteConversation
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [globalMsgResults, setGlobalMsgResults] = useState<Array<{
    conversationId: string;
    conversationTitle: string;
    message: { id: string; senderName: string; text: string; timestamp: number };
  }>>([]);
  const [requestedRoomId, setRequestedRoomId] = useState<string | null>(null);
  const [requestedLiveSetup, setRequestedLiveSetup] = useState<boolean>(false);
  const [activeFilter, setActiveFilter] = useState<ChatFolder>('all');
  const [selectedConvMenu, setSelectedConvMenu] = useState<Conversation | null>(null);
  const [confirmDeleteConv, setConfirmDeleteConv] = useState<Conversation | null>(null);
  const [confirmClearConv, setConfirmClearConv] = useState<Conversation | null>(null);
  const [isBusinessModalOpen, setIsBusinessModalOpen] = useState(false);
  const [isPulsoOpen, setIsPulsoOpen] = useState(false);
  const [pulsoProfile, setPulsoProfile] = useState<EngagementProfile | null>(null);
  const [pulsoCoins, setPulsoCoins] = useState<number | null>(null);
  const [liveCountOverride, setLiveCountOverride] = useState<number | null>(null);
  const isDark = theme.mode === 'dark' || (theme.mode === 'system' && true);
  const liveCount = liveCountOverride !== null ? liveCountOverride : activeLiveRooms.length;

  useEffect(() => {
    setLiveCountOverride(activeLiveRooms.length);
  }, [activeLiveRooms.length]);

  useEffect(() => {
    if (!pendingLiveNav || isDesktopSidebar) return;
    setActiveFilter('live');
    setRequestedRoomId(pendingLiveNav.roomId || null);
    setRequestedLiveSetup(Boolean(pendingLiveNav.startBroadcast));
    clearPendingLiveNav();
  }, [pendingLiveNav, clearPendingLiveNav, isDesktopSidebar]);

  useEffect(() => {
    const onOpenLive = (e: Event) => {
      const custom = e as CustomEvent<{ roomId?: string; startBroadcast?: boolean }>;
      if (isDesktopSidebar) {
        setIsLiveFeedOpen(true);
        return;
      }
      setActiveFilter('live');
      setRequestedRoomId(custom.detail?.roomId || null);
      setRequestedLiveSetup(Boolean(custom.detail?.startBroadcast));
    };
    window.addEventListener('nakeic:open_live_room', onOpenLive);
    return () => window.removeEventListener('nakeic:open_live_room', onOpenLive);
  }, [isDesktopSidebar, setIsLiveFeedOpen]);

  useEffect(() => {
    const q = searchQuery.trim();
    const token = localStorage.getItem('nakeic_auth_token');
    if (q.length < 2 || !token || activeFilter === 'live') {
      setGlobalMsgResults([]);
      return;
    }
    const timer = setTimeout(() => {
      fetch(`/api/messages/search?q=${encodeURIComponent(q)}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then(r => (r.ok ? r.json() : null))
        .then(d => {
          if (Array.isArray(d?.results)) {
            setGlobalMsgResults(d.results.slice(0, 8));
          }
        })
        .catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, activeFilter]);

  useEffect(() => {
    const tk = localStorage.getItem('nakeic_auth_token');
    if (tk) {
      fetch('/api/engagement/me', { headers: { Authorization: `Bearer ${tk}` } })
        .then(r => (r.ok ? r.json() : null))
        .then(d => {
          if (d?.profile) setPulsoProfile(d.profile);
          if (typeof d?.wallet?.coinsBalance === 'number') setPulsoCoins(d.wallet.coinsBalance);
        })
        .catch(() => {});
    }
  }, []);

  const handleQuickCheckIn = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const tk = localStorage.getItem('nakeic_auth_token');
    if (!tk) {
      setIsPulsoOpen(true);
      return;
    }
    try {
      const res = await fetch('/api/engagement/checkin', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tk}` }
      });
      if (res.ok) {
        const d = await res.json();
        soundEffects.playCheckInSuccess();
        if (d.profile) setPulsoProfile(d.profile);
        if (typeof d?.wallet?.coinsBalance === 'number') setPulsoCoins(d.wallet.coinsBalance);
      } else {
        setIsPulsoOpen(true);
      }
    } catch {
      setIsPulsoOpen(true);
    }
  };

  const archivedCount = conversations.filter(c => c.isArchived).length;
  const unreadCount = conversations.filter(c => (c.unreadCount || 0) > 0).length;
  const businessCount = conversations.filter(c => c.isBusiness || c.isVerifiedBusiness).length;

  const filteredConversations = conversations.filter(c => {
    // If viewing archived, only show archived
    if (activeFilter === 'archived') {
      if (!c.isArchived) return false;
    } else {
      // In all other views, hide archived unless explicitly searching
      if (c.isArchived && !searchQuery.trim()) return false;
    }

    const matchesSearch =
      (c.title || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.lastMessage && (c.lastMessage.text || '').toLowerCase().includes(searchQuery.toLowerCase()));

    if (!matchesSearch) return false;

    if (activeFilter === 'unread') return (c.unreadCount || 0) > 0;
    if (activeFilter === 'business') return c.isBusiness || c.isVerifiedBusiness;
    if (activeFilter === 'groups') return c.isGroup;
    if (activeFilter === 'channels') return c.isChannel;
    if (activeFilter === 'saved') return c.isSavedMessages;
    if (activeFilter === 'vip') return c.label === 'vip' || c.isPinned;
    return true;
  });

  const formatTimestamp = (timestamp?: number) => {
    if (!timestamp) return '';
    const date = new Date(timestamp);
    const now = new Date();
    if (date.toDateString() === now.toDateString()) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  const renderStatusTicks = (status?: string) => {
    if (!status) return null;
    if (status === 'sending') {
      return <Clock className="w-4 h-4 text-slate-400" />;
    }
    if (status === 'sent') {
      return <Check className="w-4 h-4 text-slate-400" />;
    }
    if (status === 'delivered') {
      return <CheckCheck className="w-4 h-4 text-slate-400" />;
    }
    if (status === 'read') {
      return <CheckCheck className="w-4 h-4 text-cyan-400" />;
    }
    return null;
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden relative">
      {/* Search Input Bar with WhatsApp Business Hub Button (hidden when watching TikTok Live feed for full vertical viewport) */}
      {activeFilter !== 'live' && (
        <div className="px-4 py-2.5 flex items-center gap-2">
          <div
            className="flex-1 flex items-center gap-2.5 px-3.5 py-2 rounded-2xl text-sm transition-colors border shadow-inner"
            style={{
              backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#F1F5F9',
              borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#E2E8F0',
              color: isDark ? '#F8FAFC' : '#0F172A'
            }}
          >
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              placeholder="Buscar chats, canales y productos..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full bg-transparent border-none outline-none text-xs placeholder:text-slate-500 font-medium"
            />
          </div>

          {/* WhatsApp Business Hub & Catalog Trigger Button */}
          <button
            onClick={() => setIsBusinessModalOpen(true)}
            title="Herramientas de Empresa & Catálogo NAKEIC Business"
            className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-gradient-to-r from-emerald-500/20 to-teal-500/20 hover:from-emerald-500/30 hover:to-teal-500/30 text-emerald-400 border border-emerald-500/40 text-xs font-black transition-all cursor-pointer shadow-sm active:scale-95 shrink-0"
          >
            <Briefcase className="w-4 h-4 text-emerald-400" />
            <span className="hidden sm:inline">Empresa</span>
          </button>
        </div>
      )}

      {/* Chat Folders */}
      <div className={`px-3 ${activeFilter === 'live' ? 'py-2 border-b border-white/10' : 'pb-2'} flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0`}>
        {[
          { id: 'all', label: 'Todos' },
          { id: 'unread', label: 'No leídos', count: unreadCount },
          { id: 'business', label: 'Empresas', count: businessCount },
          { id: 'groups', label: 'Grupos' },
          { id: 'live', label: 'En Vivo', count: liveCount, isLiveTab: true },
          { id: 'channels', label: 'Canales' },
          { id: 'saved', label: 'Guardados' },
          { id: 'vip', label: 'VIP' },
          ...(archivedCount > 0 ? [{ id: 'archived', label: `Archivados (${archivedCount})` }] : [])
        ].map(folder => {
          const isActive = activeFilter === folder.id;
          const isLiveFolder = (folder as { isLiveTab?: boolean }).isLiveTab;
          return (
            <button
              key={folder.id}
              onClick={() => {
                if (isLiveFolder && isDesktopSidebar) {
                  setActiveConversationId(null);
                  setIsLiveFeedOpen(true);
                  return;
                }
                setActiveFilter(folder.id as ChatFolder);
              }}
              className={`min-h-[36px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isActive
                  ? isLiveFolder
                    ? 'bg-rose-600 text-white'
                    : 'bg-cyan-500 text-slate-950 font-bold'
                  : isLiveFolder
                  ? liveCount > 0
                    ? 'bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/40'
                    : 'bg-white/5 hover:bg-rose-500/15 text-rose-400'
                  : 'bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white'
              }`}
            >
              {isLiveFolder && (
                liveCount > 0 ? (
                  <span className="relative flex h-2 w-2">
                    <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${isActive ? 'bg-white' : 'bg-rose-400'} opacity-85`} />
                    <span className={`relative inline-flex rounded-full h-2 w-2 ${isActive ? 'bg-white' : 'bg-rose-500'}`} />
                  </span>
                ) : (
                  <Video className="w-3.5 h-3.5" />
                )
              )}
              <span>{folder.label}</span>
              {typeof folder.count === 'number' && folder.count > 0 && (
                <span
                  className={`text-[11px] font-bold tabular-nums ${
                    isActive
                      ? isLiveFolder
                        ? 'text-white/90'
                        : 'text-slate-950/80'
                      : isLiveFolder
                      ? 'text-rose-300'
                      : 'text-cyan-400'
                  }`}
                >
                  {folder.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Pulso Diario & Historias / En Vivo Strip (compact retention bar above conversations) */}
      {activeFilter !== 'live' && !searchQuery.trim() && (
        <div className="px-3 pb-2 space-y-2 shrink-0">
          <div
            onClick={() => setIsPulsoOpen(true)}
            role="button"
            tabIndex={0}
            className="w-full px-3.5 py-2 rounded-2xl border flex items-center justify-between gap-2 cursor-pointer transition-colors hover:bg-white/10"
            style={{
              backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC',
              borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0'
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Flame className="w-4 h-4 text-amber-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold truncate" style={{ color: isDark ? '#F8FAFC' : '#0F172A' }}>
                  {pulsoProfile
                    ? `Racha ${pulsoProfile.streakDays}d · ${pulsoProfile.tier} Nv.${pulsoProfile.level}`
                    : 'Pulso Diario NAKEIC'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {pulsoCoins !== null && (
                <span className="text-[11px] font-bold text-amber-400 flex items-center gap-1 tabular-nums">
                  <Coins className="w-3.5 h-3.5" />
                  {pulsoCoins}
                </span>
              )}
              {pulsoProfile?.canCheckInToday ? (
                <button
                  onClick={handleQuickCheckIn}
                  className="px-2.5 py-1 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-extrabold cursor-pointer"
                >
                  +{pulsoProfile.nextCheckInReward.coins} Coins
                </button>
              ) : (
                <span className="text-[11px] font-semibold text-cyan-400">
                  Misiones ›
                </span>
              )}
            </div>
          </div>

          {(activeLiveRooms.length > 0 || statuses.length > 0) && activeFilter === 'all' && (
            <div className="flex items-center gap-3 overflow-x-auto no-scrollbar py-0.5">
              {activeLiveRooms.slice(0, 6).map(room => (
                <button
                  key={room.id}
                  onClick={() => {
                    if (isDesktopSidebar) {
                      setIsLiveFeedOpen(true);
                    } else {
                      setRequestedRoomId(room.id);
                      setActiveFilter('live');
                    }
                  }}
                  className="flex flex-col items-center gap-1 shrink-0 w-14 cursor-pointer group"
                >
                  <div className="relative p-0.5 rounded-full bg-gradient-to-tr from-rose-500 to-amber-400">
                    <Avatar
                      src={room.hostAvatar}
                      name={room.hostName || 'En Vivo'}
                      size="md"
                      className="border-2 border-slate-950 group-hover:scale-105 transition-transform"
                    />
                    <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 rounded-md bg-rose-600 text-[9px] font-bold text-white uppercase tracking-wider">
                      LIVE
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-slate-300 truncate w-full text-center">
                    {(room.hostName || 'LIVE').split(' ')[0]}
                  </span>
                </button>
              ))}

              {statuses.slice(0, 8).map(st => (
                <button
                  key={st.id}
                  onClick={() => setActiveTab('status')}
                  className="flex flex-col items-center gap-1 shrink-0 w-14 cursor-pointer group"
                >
                  <div
                    className={`p-0.5 rounded-full ${
                      st.isViewed
                        ? 'bg-slate-600'
                        : 'bg-gradient-to-tr from-cyan-400 to-emerald-400'
                    }`}
                  >
                    <Avatar
                      src={st.userAvatar}
                      name={st.userName || 'Usuario'}
                      size="md"
                      className="border-2 border-slate-950 group-hover:scale-105 transition-transform"
                    />
                  </div>
                  <span className="text-[11px] font-medium text-slate-400 truncate w-full text-center">
                    {(st.userName || 'Usuario').split(' ')[0]}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Real People Quick-Connect Strip */}
      {activeFilter === 'all' && !searchQuery.trim() && contacts.length > 0 && (
        <div className="px-3 pb-2 shrink-0">
          <div className="flex items-center justify-between px-1 mb-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <Users className="w-3.5 h-3.5 text-cyan-400" />
              <span className="tabular-nums">
                Personas ({contacts.filter(c => c.isOnline).length} en línea · {contacts.length})
              </span>
            </div>
            <button
              onClick={() => setIsNewChatModalOpen(true)}
              className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 cursor-pointer py-1"
            >
              Conectar ›
            </button>
          </div>
          <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar py-0.5">
            {[...contacts]
              .sort((a, b) => Number(Boolean(b.isOnline)) - Number(Boolean(a.isOnline)))
              .slice(0, 12)
              .map(person => {
                const liveRoom = activeLiveRooms.find(r => r.hostId === person.id);
                return (
                  <button
                    key={person.id}
                    onClick={() => {
                      if (liveRoom) {
                        if (isDesktopSidebar) {
                          setIsLiveFeedOpen(true);
                        } else {
                          setRequestedRoomId(liveRoom.id);
                          setActiveFilter('live');
                        }
                      } else {
                        setIsLiveFeedOpen(false);
                        createConversation(person).catch(() => {});
                      }
                    }}
                    title={liveRoom ? `Ver En Vivo de ${person.name}` : `Chatear con ${person.name}`}
                    className="flex flex-col items-center gap-1 shrink-0 w-14 cursor-pointer group"
                  >
                    <div className={`relative p-0.5 rounded-full ${liveRoom ? 'bg-gradient-to-tr from-rose-500 to-amber-400' : ''}`}>
                      <Avatar
                        src={person.avatarUrl}
                        name={person.name || 'Usuario'}
                        size="md"
                        className="border-2 border-slate-900 group-hover:scale-105 transition-transform"
                      />
                      {liveRoom ? (
                        <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 rounded-md bg-rose-600 text-[9px] font-bold text-white uppercase tracking-wider">
                          LIVE
                        </span>
                      ) : (
                        <span
                          className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-slate-900 ${
                            person.isOnline ? 'bg-emerald-400' : 'bg-slate-500'
                          }`}
                        />
                      )}
                    </div>
                    <span className="text-[11px] font-medium text-slate-300 truncate w-full text-center">
                      {(person.name || 'Usuario').split(' ')[0]}
                    </span>
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {/* WhatsApp Archived banner row if any archived and not currently in archived/live filter */}
      {archivedCount > 0 && activeFilter !== 'archived' && activeFilter !== 'live' && (
        <button
          onClick={() => setActiveFilter('archived')}
          className="mx-3 my-1 px-4 py-2.5 rounded-2xl flex items-center justify-between text-xs font-bold hover:bg-white/5 cursor-pointer transition-colors border border-white/5"
          style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#F8FAFC' }}
        >
          <div className="flex items-center gap-3">
            <Archive className="w-4 h-4 text-slate-400" />
            <span style={{ color: isDark ? '#FFFFFF' : '#0F172A' }}>Archivados</span>
          </div>
          <span className="text-cyan-400 text-xs font-black">{archivedCount}</span>
        </button>
      )}

      {/* NAKEIC Live Vertical Video Hub (Mobile) OR Conversations List */}
      {activeFilter === 'live' && !isDesktopSidebar ? (
        <LiveFeedView
          initialRoomId={requestedRoomId || undefined}
          initialStartBroadcast={requestedLiveSetup}
          onCountChange={setLiveCountOverride}
          onExitToChats={() => {
            setRequestedRoomId(null);
            setRequestedLiveSetup(false);
            setActiveFilter('all');
          }}
        />
      ) : (
      <div className="flex-1 overflow-y-auto divide-y divide-white/5 px-2">
        {globalMsgResults.length > 0 && (
          <div className="py-2 px-2 space-y-1">
            <p className="text-[11px] font-bold text-cyan-400 uppercase tracking-wider tabular-nums">
              Mensajes encontrados ({globalMsgResults.length})
            </p>
            {globalMsgResults.map(res => (
              <button
                key={res.message.id}
                onClick={() => {
                  setIsLiveFeedOpen(false);
                  setActiveConversationId(res.conversationId);
                }}
                className="w-full p-2.5 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/15 border border-cyan-500/20 text-left cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs font-bold text-white">
                  <span>{res.conversationTitle}</span>
                  <span className="text-[11px] text-slate-400">{res.message.senderName}</span>
                </div>
                <p className="text-xs text-slate-300 truncate">{res.message.text}</p>
              </button>
            ))}
          </div>
        )}

        {filteredConversations.length === 0 ? (
          <div className="py-16 px-4 text-center space-y-3">
            <p className="text-slate-400 text-sm font-medium">
              {activeFilter === 'archived'
                ? 'No hay chats archivados'
                : 'No hay conversaciones en esta vista'}
            </p>
            {activeFilter === 'all' && (
              <button
                onClick={() => setIsNewChatModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer"
                style={{ backgroundColor: theme.primaryColor }}
              >
                <MessageSquarePlus className="w-4 h-4" />
                <span>Iniciar nuevo chat</span>
              </button>
            )}
          </div>
        ) : (
          filteredConversations.map((conv: Conversation) => {
            const isUserSender = conv.lastMessage?.senderId === currentUser.id;
            const labelObj = conv.label ? BUSINESS_LABELS[conv.label] : null;
            const isSelectedDesktop = isDesktopSidebar && activeConversationId === conv.id;

            return (
              <div
                key={conv.id}
                className={`relative group/item flex items-center rounded-2xl transition-colors ${
                  isSelectedDesktop ? 'bg-white/10' : ''
                }`}
              >
                <button
                  onClick={() => {
                    setIsLiveFeedOpen(false);
                    setActiveConversationId(conv.id);
                  }}
                  className="flex-1 min-h-[64px] py-2.5 px-3 flex items-center gap-3 rounded-2xl transition-colors hover:bg-white/5 text-left cursor-pointer min-w-0"
                >
                  {/* Avatar */}
                  <div className="relative shrink-0">
                    {conv.isSavedMessages ? (
                      <div className="w-13 h-13 rounded-2xl bg-gradient-to-tr from-cyan-500 to-blue-600 flex items-center justify-center text-white shadow-md">
                        <Bookmark className="w-6 h-6 fill-white/20" />
                      </div>
                    ) : (
                      <>
                        <Avatar
                          src={conv.avatarUrl}
                          name={conv.title || 'Chat'}
                          size="lg"
                          rounded={conv.isChannel ? '2xl' : 'full'}
                          className={conv.isChannel ? 'ring-2 ring-blue-500/30' : 'ring-1 ring-white/10'}
                        />
                        {conv.isVerifiedBusiness && (
                          <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-emerald-500 flex items-center justify-center text-white border-2 border-slate-900 shadow">
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </span>
                        )}
                        {!conv.isGroup && !conv.isSavedMessages && !conv.isChannel && (() => {
                          const otherId = (conv.memberIds || []).find(id => id !== currentUser.id);
                          const peer = otherId ? contacts.find(c => c.id === otherId) : undefined;
                          const peerOnline = Boolean(peer?.isOnline);
                          return (
                            <span
                              className={`absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full border-2 border-slate-900 shadow-sm ${
                                peerOnline ? 'bg-emerald-500' : 'bg-slate-500'
                              }`}
                            />
                          );
                        })()}
                      </>
                    )}
                  </div>

                  {/* Conversation Body */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <h3
                          className="text-[15px] font-bold truncate tracking-tight"
                          style={{ color: isDark ? '#FFFFFF' : '#0F172A' }}
                        >
                          {conv.title}
                        </h3>
                        {conv.isVerifiedBusiness && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 fill-emerald-500/20" />
                        )}
                      </div>
                      <span className="text-xs text-slate-400 shrink-0 font-medium tabular-nums">
                        {formatTimestamp(conv.lastMessage?.timestamp)}
                      </span>
                    </div>

                    {/* Clean Unboxed Metadata Row */}
                    {(labelObj || conv.businessCategory || conv.isChannel || conv.isSavedMessages) && (
                      <div className="flex items-center gap-1.5 mb-0.5 text-xs text-slate-400 truncate">
                        {conv.isChannel && <span className="text-blue-400 font-semibold">Canal</span>}
                        {conv.isSavedMessages && <span className="text-cyan-400 font-semibold">Nube personal</span>}
                        {labelObj && (
                          <span className="font-semibold" style={{ color: labelObj.color }}>
                            {labelObj.name}
                          </span>
                        )}
                        {conv.businessCategory && (
                          <>
                            {(labelObj || conv.isChannel) && <span aria-hidden="true">·</span>}
                            <span className="truncate">{conv.businessCategory}</span>
                          </>
                        )}
                        {conv.isChannel && conv.channelSubscribers && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{conv.channelSubscribers} suscriptores</span>
                          </>
                        )}
                      </div>
                    )}

                    {/* Message preview and badge */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 text-[13px] text-slate-300 truncate">
                        {isUserSender && renderStatusTicks(conv.lastMessage?.status)}
                        {conv.isTyping ? (
                          <span className="font-semibold text-emerald-400">
                            escribiendo...
                          </span>
                        ) : (
                          <span className="truncate leading-tight text-slate-400">
                            {conv.lastMessage?.productCard
                              ? `Catálogo: ${conv.lastMessage.productCard.title}`
                              : conv.lastMessage?.type === 'voice'
                              ? 'Mensaje de voz'
                              : conv.lastMessage?.type === 'image'
                              ? 'Foto'
                              : conv.lastMessage?.type === 'file'
                              ? conv.lastMessage.fileName || 'Archivo'
                              : conv.lastMessage?.text || 'Nueva conversación'}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {conv.isMuted && <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
                        {conv.isPinned && <Pin className="w-3.5 h-3.5 text-cyan-400 rotate-45" />}
                        {(conv.unreadCount || 0) > 0 && (
                          <span
                            className="min-w-5 h-5 px-1.5 rounded-full text-[11px] font-bold text-white flex items-center justify-center tabular-nums"
                            style={{ backgroundColor: theme.primaryColor }}
                          >
                            {conv.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>

                {/* Touch-Friendly 44px Context Menu Trigger */}
                <button
                  onClick={e => {
                    e.stopPropagation();
                    setSelectedConvMenu(selectedConvMenu?.id === conv.id ? null : conv);
                  }}
                  title="Opciones de chat"
                  aria-label="Opciones de chat"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/10 opacity-75 group-hover/item:opacity-100 transition-opacity cursor-pointer"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
              </div>
            );
          })
        )}
      </div>
      )}

      {/* Conversation Context Menu Modal (WhatsApp style) */}
      {selectedConvMenu && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div
            className="w-full max-w-xs rounded-3xl border shadow-2xl p-3 space-y-1 animate-in fade-in zoom-in-95 duration-150"
            style={{
              backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
              borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#CBD5E1',
              color: isDark ? '#FFFFFF' : '#0F172A'
            }}
          >
            <div className="px-3 py-2 border-b border-white/5 flex items-center justify-between">
              <span className="font-bold text-xs truncate max-w-[200px]">
                {selectedConvMenu.title}
              </span>
              <button
                onClick={() => setSelectedConvMenu(null)}
                className="p-1 text-slate-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Pin / Unpin */}
            <button
              onClick={() => {
                togglePinConversation(selectedConvMenu.id);
                setSelectedConvMenu(null);
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/5 text-xs font-semibold cursor-pointer text-left"
            >
              <Pin className="w-4 h-4 text-cyan-400" />
              <span>{selectedConvMenu.isPinned ? 'Desfijar chat' : 'Fijar chat'}</span>
            </button>

            {/* Archive / Unarchive */}
            <button
              onClick={() => {
                toggleArchiveConversation(selectedConvMenu.id);
                setSelectedConvMenu(null);
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/5 text-xs font-semibold cursor-pointer text-left"
            >
              {selectedConvMenu.isArchived ? (
                <>
                  <ArchiveRestore className="w-4 h-4 text-emerald-400" />
                  <span>Desarchivar chat</span>
                </>
              ) : (
                <>
                  <Archive className="w-4 h-4 text-slate-400" />
                  <span>Archivar chat</span>
                </>
              )}
            </button>

            {/* Mute / Unmute */}
            <button
              onClick={() => {
                toggleMuteConversation(selectedConvMenu.id);
                setSelectedConvMenu(null);
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/5 text-xs font-semibold cursor-pointer text-left"
            >
              {selectedConvMenu.isMuted ? (
                <>
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                  <span>Desactivar silencio</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-4 h-4 text-slate-400" />
                  <span>Silenciar notificaciones</span>
                </>
              )}
            </button>

            {/* Mark as read / unread */}
            <button
              onClick={() => {
                toggleMarkUnreadConversation(selectedConvMenu.id);
                setSelectedConvMenu(null);
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/5 text-xs font-semibold cursor-pointer text-left"
            >
              {selectedConvMenu.unreadCount > 0 ? (
                <>
                  <MailCheck className="w-4 h-4 text-cyan-400" />
                  <span>Marcar como leído</span>
                </>
              ) : (
                <>
                  <Mail className="w-4 h-4 text-cyan-400" />
                  <span>Marcar como no leído</span>
                </>
              )}
            </button>

            {/* Clear conversation messages */}
            <button
              onClick={() => {
                setConfirmClearConv(selectedConvMenu);
                setSelectedConvMenu(null);
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/5 text-xs font-semibold cursor-pointer text-left text-amber-400"
            >
              <Eraser className="w-4 h-4" />
              <span>Vaciar chat</span>
            </button>

            {/* Delete conversation */}
            <button
              onClick={() => {
                setConfirmDeleteConv(selectedConvMenu);
                setSelectedConvMenu(null);
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-rose-500/10 text-xs font-semibold cursor-pointer text-left text-rose-400"
            >
              <Trash2 className="w-4 h-4" />
              <span>Eliminar conversación</span>
            </button>
          </div>
        </div>
      )}

      {/* Clear Chat Confirmation Modal */}
      {confirmClearConv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div
            className="w-full max-w-sm rounded-3xl border shadow-2xl p-5 space-y-3"
            style={{
              backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
              borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#CBD5E1',
              color: isDark ? '#FFFFFF' : '#0F172A'
            }}
          >
            <h3 className="font-bold text-base">¿Vaciar este chat?</h3>
            <p className="text-xs text-slate-400">
              Se eliminarán todos los mensajes de la conversación con "{confirmClearConv.title}".
            </p>
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setConfirmClearConv(null)}
                className="flex-1 py-2 rounded-xl bg-white/5 text-xs font-semibold cursor-pointer hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  clearConversationMessages(confirmClearConv.id);
                  setConfirmClearConv(null);
                }}
                className="flex-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-black text-xs font-bold cursor-pointer"
              >
                Vaciar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Conversation Confirmation Modal */}
      {confirmDeleteConv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div
            className="w-full max-w-sm rounded-3xl border shadow-2xl p-5 space-y-3"
            style={{
              backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
              borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#CBD5E1',
              color: isDark ? '#FFFFFF' : '#0F172A'
            }}
          >
            <h3 className="font-bold text-base">¿Eliminar conversación?</h3>
            <p className="text-xs text-slate-400">
              Esta conversación será eliminada por completo de tu lista de chats.
            </p>
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setConfirmDeleteConv(null)}
                className="flex-1 py-2 rounded-xl bg-white/5 text-xs font-semibold cursor-pointer hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  deleteConversation(confirmDeleteConv.id);
                  setConfirmDeleteConv(null);
                }}
                className="flex-1 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold cursor-pointer"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Action Buttons (New Chat & New Group) */}
      {activeFilter !== 'live' && (
        <div className="absolute bottom-4 right-4 flex flex-col gap-2.5 z-10">
          <button
            onClick={() => setIsNewGroupModalOpen(true)}
            title="Crear Nuevo Grupo"
            className="w-11 h-11 rounded-2xl bg-slate-800/90 text-cyan-400 border border-cyan-500/30 flex items-center justify-center shadow-lg hover:scale-105 active:scale-95 transition-all cursor-pointer backdrop-blur-sm"
          >
            <Plus className="w-5 h-5" />
          </button>

          <button
            onClick={() => setIsNewChatModalOpen(true)}
            title="Iniciar Nuevo Chat Privado"
            className="w-14 h-14 rounded-2xl shadow-xl flex items-center justify-center text-white hover:scale-105 active:scale-95 transition-all cursor-pointer ring-2 ring-white/20"
            style={{ backgroundColor: theme.primaryColor }}
          >
            <MessageSquarePlus className="w-7 h-7" />
          </button>
        </div>
      )}

      {/* Business Hub Modal (Catalog, Profile, Quick Replies, Labels, Analytics) */}
      <BusinessHubModal
        isOpen={isBusinessModalOpen}
        onClose={() => setIsBusinessModalOpen(false)}
        onSendProductToChat={(product) => {
          const targetConv =
            conversations.find(c => !c.isSavedMessages && c.id === 'conv_group_general') ||
            conversations.find(c => !c.isSavedMessages) ||
            conversations[0];
          setIsBusinessModalOpen(false);
          if (targetConv) {
            sendMessage(targetConv.id, `🛍️ ${product.title} · ${product.price}`, 'text', { productCard: product });
            setActiveConversationId(targetConv.id);
          } else {
            setIsNewChatModalOpen(true);
          }
        }}
      />

      {/* Pulso Diario Modal (Streaks, Missions, Ranks & Leaderboard) */}
      <PulsoModal
        isOpen={isPulsoOpen}
        onClose={() => setIsPulsoOpen(false)}
        onProfileUpdated={(p, w) => {
          if (p) setPulsoProfile(p);
          if (typeof w?.coinsBalance === 'number') setPulsoCoins(w.coinsBalance);
        }}
      />
    </div>
  );
};
