import React, { useState } from 'react';
import { X, Search, Share2, Phone, Video, MessageSquare, Check, Copy } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Contact } from '../../types';

export const NewChatModal: React.FC = () => {
  const {
    isNewChatModalOpen,
    setIsNewChatModalOpen,
    contacts,
    currentUser,
    activeLiveRooms,
    createConversation,
    startCall,
    openLiveRoom,
    theme
  } = useApp();

  const [query, setQuery] = useState('');
  const [copiedAppLink, setCopiedAppLink] = useState(false);
  const isDark = theme.mode === 'dark' || (theme.mode === 'system' && true);

  if (!isNewChatModalOpen) return null;

  const appConnectUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?connect=${encodeURIComponent(currentUser.id)}`
      : '';

  const handleShareAppLink = async () => {
    if (!appConnectUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Conecta conmigo en NAKEIC',
          text: `Únete a NAKEIC para chatear, hacer videollamadas y ver transmisiones en vivo con ${currentUser.displayName}.`,
          url: appConnectUrl
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    navigator.clipboard?.writeText?.(appConnectUrl);
    setCopiedAppLink(true);
    setTimeout(() => setCopiedAppLink(false), 2000);
  };

  const filtered = contacts
    .filter(c =>
      (c.name || '').toLowerCase().includes(query.toLowerCase()) ||
      (c.username || '').toLowerCase().includes(query.toLowerCase()) ||
      (c.phoneNumber || '').includes(query)
    )
    .sort((a, b) => Number(Boolean(b.isOnline)) - Number(Boolean(a.isOnline)));

  const handleSelectContact = (contact: Contact) => {
    createConversation(contact).catch(() => {});
    setIsNewChatModalOpen(false);
  };

  return (
    <div className="absolute inset-0 z-50 bg-black/70 backdrop-blur-xs flex flex-col justify-end p-2 animate-in fade-in duration-150">
      <div
        className="w-full h-[85%] rounded-3xl flex flex-col overflow-hidden border shadow-2xl"
        style={{
          backgroundColor: isDark ? '#111827' : '#FFFFFF',
          borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#E2E8F0',
          color: isDark ? '#F8FAFC' : '#0F172A'
        }}
      >
        {/* Header */}
        <div className="px-4 py-3 flex items-center justify-between border-b border-white/5 shrink-0">
          <div>
            <h3 className="text-sm font-bold">Conectar con Personas Reales</h3>
            <p className="text-[10px] text-slate-400">Chatea, llama o entra directo a su En Vivo</p>
          </div>
          <button
            onClick={() => setIsNewChatModalOpen(false)}
            className="p-1.5 rounded-full hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Share Real Direct Connect Link */}
        <div className="px-3 pt-3 shrink-0 space-y-2">
          <button
            onClick={handleShareAppLink}
            className="w-full px-3 py-2.5 rounded-2xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-cyan-500/25 text-cyan-300 flex items-center justify-center shrink-0">
                <Share2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-cyan-300 truncate">Compartir mi enlace directo de NAKEIC</p>
                <p className="text-[10px] text-slate-400 truncate">Para que cualquier persona real te escriba al instante</p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-xl bg-cyan-500 text-slate-950 text-[10px] font-bold flex items-center gap-1 shrink-0">
              {copiedAppLink ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>{copiedAppLink ? 'Copiado' : 'Enviar'}</span>
            </span>
          </button>

          <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-white/5 border border-white/10 text-xs">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              placeholder="Buscar por nombre, usuario o teléfono..."
              value={query}
              onChange={e => setQuery(e.target.value)}
              className="w-full bg-transparent border-none outline-none"
            />
          </div>
        </div>

        {/* Contacts List */}
        <div className="flex-1 overflow-y-auto px-3 pt-3 space-y-2 pb-4 text-xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block px-2">
            Usuarios reales en NAKEIC ({filtered.length})
          </span>
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              Aún no hay otros usuarios que coincidan con tu búsqueda. Comparte tu enlace directo arriba para conectar.
            </div>
          ) : (
            <div className="space-y-1">
              {filtered.map(c => {
                const liveRoom = activeLiveRooms.find(r => r.hostId === c.id);
                return (
                  <div
                    key={c.id}
                    className="w-full flex items-center justify-between p-2 rounded-2xl hover:bg-white/5 transition-colors gap-2"
                  >
                    <button
                      onClick={() => handleSelectContact(c)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="relative shrink-0">
                        <img
                          src={c.avatarUrl}
                          alt={c.name}
                          className="w-10 h-10 rounded-full object-cover ring-1 ring-white/10"
                        />
                        <span
                          className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-slate-900 ${
                            c.isOnline ? 'bg-emerald-400' : 'bg-slate-500'
                          }`}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="font-semibold text-xs truncate">{c.name}</p>
                          {c.isOnline && (
                            <span className="text-[9px] font-bold text-emerald-400 shrink-0">En línea</span>
                          )}
                        </div>
                        <p className="text-[10px] text-slate-400 truncate">
                          {c.username ? `@${c.username} · ` : ''}{c.bio || 'Disponible en NAKEIC'}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {liveRoom && (
                        <button
                          onClick={() => {
                            setIsNewChatModalOpen(false);
                            openLiveRoom(liveRoom.id);
                          }}
                          className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer animate-pulse"
                        >
                          EN VIVO
                        </button>
                      )}
                      <button
                        onClick={() => handleSelectContact(c)}
                        title="Enviar mensaje"
                        className="p-2 rounded-xl bg-white/5 hover:bg-cyan-500/20 text-cyan-400 cursor-pointer"
                      >
                        <MessageSquare className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => {
                          setIsNewChatModalOpen(false);
                          startCall(c.name, c.avatarUrl, false, c.id);
                        }}
                        title="Llamada de voz"
                        className="p-2 rounded-xl bg-white/5 hover:bg-emerald-500/20 text-emerald-400 cursor-pointer"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => {
                          setIsNewChatModalOpen(false);
                          startCall(c.name, c.avatarUrl, true, c.id);
                        }}
                        title="Videollamada"
                        className="p-2 rounded-xl bg-white/5 hover:bg-blue-500/20 text-blue-400 cursor-pointer"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
