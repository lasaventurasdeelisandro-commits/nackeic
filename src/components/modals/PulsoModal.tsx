import React, { useState, useEffect, useCallback } from 'react';
import {
  Flame,
  Trophy,
  CheckCircle2,
  Coins,
  X,
  Sparkles,
  Volume2,
  VolumeX,
  Zap,
  Target,
  Lock
} from 'lucide-react';
import {
  EngagementLeaderboardEntry,
  EngagementProfile,
  WalletAccount
} from '../../types';
import { soundEffects } from '../../services/soundEffects';

interface PulsoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProfileUpdated?: (profile: EngagementProfile | null, wallet?: WalletAccount | null) => void;
}

export const PulsoModal: React.FC<PulsoModalProps> = ({
  isOpen,
  onClose,
  onProfileUpdated
}) => {
  const [tab, setTab] = useState<'pulso' | 'ranking'>('pulso');
  const [profile, setProfile] = useState<EngagementProfile | null>(null);
  const [wallet, setWallet] = useState<WalletAccount | null>(null);
  const [leaderboard, setLeaderboard] = useState<EngagementLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [soundsOn, setSoundsOn] = useState<boolean>(() => soundEffects.isEnabled());

  const token = typeof window !== 'undefined' ? localStorage.getItem('nakeic_auth_token') : null;

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const lbRes = await fetch('/api/engagement/leaderboard');
      if (lbRes.ok) {
        const lbJson = await lbRes.json();
        if (Array.isArray(lbJson?.leaderboard)) {
          setLeaderboard(lbJson.leaderboard);
        }
      }

      const tk = localStorage.getItem('nakeic_auth_token');
      if (tk) {
        const meRes = await fetch('/api/engagement/me', {
          headers: { Authorization: `Bearer ${tk}` }
        });
        if (meRes.ok) {
          const meJson = await meRes.json();
          setProfile(meJson.profile || null);
          setWallet(meJson.wallet || null);
          onProfileUpdated?.(meJson.profile || null, meJson.wallet || null);
        }
      }
    } catch {
      // ignore network error
    } finally {
      setLoading(false);
    }
  }, [onProfileUpdated]);

  useEffect(() => {
    if (isOpen) {
      setFeedback(null);
      loadData();
    }
  }, [isOpen, loadData]);

  if (!isOpen) return null;

  const handleCheckIn = async () => {
    const tk = localStorage.getItem('nakeic_auth_token');
    if (!tk) {
      setFeedback({ type: 'err', text: 'Inicia sesión verificada para reclamar tu racha diaria.' });
      return;
    }
    setClaimingId('checkin');
    setFeedback(null);
    try {
      const res = await fetch('/api/engagement/checkin', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tk}` }
      });
      const d = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: d?.error || 'No se pudo completar el registro diario.' });
        return;
      }
      soundEffects.playCheckInSuccess();
      setProfile(d.profile);
      setWallet(d.wallet);
      onProfileUpdated?.(d.profile, d.wallet);
      setFeedback({
        type: 'ok',
        text: `+${d.coinsGranted} Coins y +${d.xpGranted} XP acreditados (Racha ${d.profile.streakDays}d).`
      });
      loadData();
    } catch {
      setFeedback({ type: 'err', text: 'Error de red al registrar Pulso Diario.' });
    } finally {
      setClaimingId(null);
    }
  };

  const handleClaimMission = async (missionId: string) => {
    const tk = localStorage.getItem('nakeic_auth_token');
    if (!tk) return;
    setClaimingId(missionId);
    setFeedback(null);
    try {
      const res = await fetch('/api/engagement/missions/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}` },
        body: JSON.stringify({ missionId })
      });
      const d = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: d?.error || 'Misión no disponible aún.' });
        return;
      }
      soundEffects.playChestWin();
      setProfile(d.profile);
      setWallet(d.wallet);
      onProfileUpdated?.(d.profile, d.wallet);
      setFeedback({
        type: 'ok',
        text: `Misión reclamada: +${d.coinsGranted} Coins y +${d.xpGranted} XP.`
      });
      loadData();
    } catch {
      setFeedback({ type: 'err', text: 'Error de red reclamando misión.' });
    } finally {
      setClaimingId(null);
    }
  };

  const toggleSoundPref = () => {
    const next = !soundsOn;
    soundEffects.setEnabled(next);
    setSoundsOn(next);
    if (next) soundEffects.playMessagePop();
  };

  const xpSpan = profile ? Math.max(1, profile.nextLevelXp - profile.currentLevelBaseXp) : 120;
  const xpIntoLevel = profile ? Math.max(0, profile.xp - profile.currentLevelBaseXp) : 0;
  const xpPct = Math.min(100, Math.round((xpIntoLevel / xpSpan) * 100));
  const schedule = profile?.streakScheduleCoins || [15, 20, 30, 40, 50, 75, 100];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-slate-900 border border-white/12 text-white max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/35 flex items-center justify-center text-amber-400">
              <Flame className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold tracking-tight">Pulso Diario NAKEIC</h2>
              <p className="text-[11px] text-slate-400">
                {profile
                  ? `${profile.tier} · Nivel ${profile.level} · Racha ${profile.streakDays}d`
                  : 'Rachas, misiones y clasificación real'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={toggleSoundPref}
              title={soundsOn ? 'Silenciar efectos' : 'Activar sonidos'}
              className="min-h-[38px] min-w-[38px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
            >
              {soundsOn ? <Volume2 className="w-4 h-4 text-cyan-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
            </button>
            <button
              onClick={onClose}
              className="min-h-[38px] min-w-[38px] rounded-xl hover:bg-white/10 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="px-4 pt-2.5 flex items-center gap-2 shrink-0">
          <button
            onClick={() => setTab('pulso')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              tab === 'pulso' ? 'bg-cyan-500 text-slate-950' : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            Racha y Misiones
          </button>
          <button
            onClick={() => setTab('ranking')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              tab === 'ranking' ? 'bg-amber-400 text-slate-950' : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            Clasificación Global
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {feedback && (
            <div
              className={`px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                feedback.type === 'ok'
                  ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300'
                  : 'bg-rose-500/15 border border-rose-500/35 text-rose-300'
              }`}
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>{feedback.text}</span>
            </div>
          )}

          {tab === 'ranking' ? (
            <div className="space-y-2">
              {leaderboard.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-8">
                  {loading ? 'Cargando clasificación...' : 'Aún no hay actividad registrada hoy.'}
                </p>
              ) : (
                leaderboard.map((entry, idx) => (
                  <div
                    key={entry.userId}
                    className="p-2.5 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-xl text-xs font-black flex items-center justify-center shrink-0 tabular-nums ${
                          idx === 0
                            ? 'bg-amber-400 text-slate-950'
                            : idx === 1
                            ? 'bg-slate-300 text-slate-950'
                            : idx === 2
                            ? 'bg-amber-700 text-white'
                            : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <img
                        src={entry.avatarUrl || 'https://api.dicebear.com/7.x/bottts/svg?seed=' + entry.userId}
                        alt={entry.displayName}
                        className="w-9 h-9 rounded-full object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate">{entry.displayName}</p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {entry.tier} · Nv. {entry.level} · 🔥 {entry.streakDays}d
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-extrabold text-cyan-400 tabular-nums">{entry.xp.toLocaleString()} XP</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : !token ? (
            <div className="p-5 rounded-2xl bg-white/5 border border-white/10 text-center space-y-2.5">
              <Lock className="w-8 h-8 text-cyan-400 mx-auto" />
              <p className="text-sm font-bold">Inicia sesión para activar tu Pulso Diario</p>
              <p className="text-xs text-slate-400">
                Tu racha diaria, nivel y recompensas en NAKEIC Coins reales se validan únicamente con tu cuenta autenticada.
              </p>
            </div>
          ) : !profile ? (
            <p className="text-xs text-slate-400 text-center py-8">Cargando tu progreso...</p>
          ) : (
            <>
              {/* XP & Wallet Overview */}
              <div className="p-3.5 rounded-2xl bg-gradient-to-br from-slate-800 to-slate-900 border border-white/10 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <div>
                    <span className="text-cyan-400 font-extrabold uppercase tracking-wide">{profile.tier}</span>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span className="font-bold text-white tabular-nums">Nivel {profile.level}</span>
                  </div>
                  <div className="flex items-center gap-1.5 font-extrabold text-amber-300 tabular-nums">
                    <Coins className="w-3.5 h-3.5" />
                    <span>{(wallet?.coinsBalance ?? 0).toLocaleString()} Coins</span>
                  </div>
                </div>

                <div className="w-full h-2.5 rounded-full bg-black/50 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-400 to-amber-400 transition-all duration-300"
                    style={{ width: `${xpPct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                  <span>{profile.xp} XP totales</span>
                  <span>Siguiente nivel: {profile.nextLevelXp} XP</span>
                </div>
              </div>

              {/* 7-Day Escalating Check-In Strip */}
              <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Zap className="w-4 h-4 text-amber-400" />
                    <span className="text-xs font-bold">Racha de 7 días</span>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    Mejor racha: {profile.bestStreak}d
                  </span>
                </div>

                <div className="grid grid-cols-7 gap-1.5">
                  {schedule.map((coins, i) => {
                    const dayNum = i + 1;
                    const currentMod = profile.streakDays === 0 ? 0 : ((profile.streakDays - 1) % 7) + 1;
                    const completed = profile.streakDays > 0 && dayNum <= currentMod;
                    const isNext = profile.canCheckInToday && dayNum === profile.nextCheckInReward.dayIndex;
                    return (
                      <div
                        key={dayNum}
                        className={`p-1.5 rounded-xl border text-center space-y-0.5 ${
                          completed
                            ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-300'
                            : isNext
                            ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                            : 'bg-black/30 border-white/10 text-slate-400'
                        }`}
                      >
                        <p className="text-[9px] font-bold">D{dayNum}</p>
                        <p className="text-[11px] font-black tabular-nums">+{coins}</p>
                      </div>
                    );
                  })}
                </div>

                <button
                  onClick={handleCheckIn}
                  disabled={!profile.canCheckInToday || claimingId === 'checkin'}
                  className={`w-full min-h-[44px] py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                    profile.canCheckInToday
                      ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 hover:brightness-105 shadow-lg shadow-amber-500/20'
                      : 'bg-white/10 text-slate-400 cursor-default'
                  }`}
                >
                  {profile.canCheckInToday ? (
                    <>
                      <Flame className="w-4 h-4" />
                      <span>
                        {claimingId === 'checkin'
                          ? 'Registrando...'
                          : `Reclamar Pulso Día ${profile.nextCheckInReward.dayIndex} (+${profile.nextCheckInReward.coins} Coins)`}
                      </span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span>Pulso de hoy completado · Vuelve mañana</span>
                    </>
                  )}
                </button>
              </div>

              {/* Daily Missions */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold flex items-center gap-1.5 text-slate-200">
                    <Target className="w-4 h-4 text-cyan-400" />
                    <span>Misiones Diarias</span>
                  </h3>
                  <span className="text-[11px] text-slate-400">Reinicio 00:00 UTC</span>
                </div>

                {profile.missions.map((m) => {
                  const done = m.progress >= m.target;
                  const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
                  return (
                    <div
                      key={m.id}
                      className="p-3 rounded-2xl bg-white/5 border border-white/10 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white">{m.title}</p>
                          <p className="text-[11px] text-slate-400">{m.description}</p>
                        </div>
                        <button
                          onClick={() => handleClaimMission(m.id)}
                          disabled={!done || m.claimed || claimingId === m.id}
                          className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold shrink-0 cursor-pointer ${
                            m.claimed
                              ? 'bg-emerald-500/20 text-emerald-300 cursor-default'
                              : done
                              ? 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                              : 'bg-white/10 text-slate-400 cursor-default'
                          }`}
                        >
                          {m.claimed
                            ? 'Listo'
                            : claimingId === m.id
                            ? '...'
                            : done
                            ? `Reclamar +${m.rewardCoins}`
                            : `${m.progress}/${m.target}`}
                        </button>
                      </div>

                      <div className="h-1.5 rounded-full bg-black/50 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            m.claimed ? 'bg-emerald-400' : 'bg-cyan-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
