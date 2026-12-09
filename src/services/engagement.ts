export type EngagementMissionKey =
  | 'send_messages'
  | 'react_live'
  | 'view_or_post_status'
  | 'send_gift_or_drop';

export interface DailyMissionRecord {
  id: EngagementMissionKey;
  title: string;
  description: string;
  target: number;
  progress: number;
  rewardCoins: number;
  rewardXp: number;
  claimed: boolean;
}

export type NakeicRankTier = 'Explorador' | 'Creador' | 'Estrella' | 'Leyenda';

export interface EngagementProfile {
  userId: string;
  streakDays: number;
  bestStreak: number;
  lastCheckInDate: string | null; // YYYY-MM-DD (UTC)
  xp: number;
  level: number;
  tier: NakeicRankTier;
  totalCheckIns: number;
  missionsDate: string; // YYYY-MM-DD (UTC)
  missions: DailyMissionRecord[];
  updatedAt: number;
}

export const DAILY_STREAK_COINS = [15, 20, 30, 40, 50, 75, 100];
export const DAILY_STREAK_XP = [25, 35, 45, 60, 75, 100, 150];

interface MissionTemplate {
  id: EngagementMissionKey;
  title: string;
  description: string;
  target: number;
  rewardCoins: number;
  rewardXp: number;
}

const DAILY_MISSION_TEMPLATES: MissionTemplate[] = [
  {
    id: 'send_messages',
    title: 'Conexión Activa',
    description: 'Envía 3 mensajes cifrados en tus chats o grupos',
    target: 3,
    rewardCoins: 20,
    rewardXp: 35
  },
  {
    id: 'react_live',
    title: 'Energía en Directo',
    description: 'Envía 5 reacciones o únete a transmisiones en NAKEIC LIVE',
    target: 5,
    rewardCoins: 25,
    rewardXp: 45
  },
  {
    id: 'view_or_post_status',
    title: 'Pulso Social',
    description: 'Publica un Estado 24h o reacciona a la historia de un amigo',
    target: 1,
    rewardCoins: 15,
    rewardXp: 30
  },
  {
    id: 'send_gift_or_drop',
    title: 'Impulso de Creador',
    description: 'Inicia un Directo, envía un regalo o lanza un Cofre Sorpresa',
    target: 1,
    rewardCoins: 40,
    rewardXp: 70
  }
];

export function getUtcDateString(ts = Date.now()): string {
  return new Date(ts).toISOString().slice(0, 10);
}

export function getYesterdayUtcDateString(ts = Date.now()): string {
  return new Date(ts - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function computeLevelAndTier(xp: number): { level: number; tier: NakeicRankTier; nextLevelXp: number; currentLevelBaseXp: number } {
  // Progressive XP curve: level 1 starts at 0, level N requires ~120 * (N-1)^1.25
  let level = 1;
  while (level < 100) {
    const threshold = Math.floor(120 * Math.pow(level, 1.25));
    if (xp < threshold) {
      const prevThreshold = level === 1 ? 0 : Math.floor(120 * Math.pow(level - 1, 1.25));
      const tier: NakeicRankTier =
        level >= 15 ? 'Leyenda' : level >= 8 ? 'Estrella' : level >= 4 ? 'Creador' : 'Explorador';
      return { level, tier, nextLevelXp: threshold, currentLevelBaseXp: prevThreshold };
    }
    level++;
  }
  return { level: 100, tier: 'Leyenda', nextLevelXp: xp + 1000, currentLevelBaseXp: xp };
}

function createFreshDailyMissions(): DailyMissionRecord[] {
  return DAILY_MISSION_TEMPLATES.map((tpl) => ({
    id: tpl.id,
    title: tpl.title,
    description: tpl.description,
    target: tpl.target,
    progress: 0,
    rewardCoins: tpl.rewardCoins,
    rewardXp: tpl.rewardXp,
    claimed: false
  }));
}

export class EngagementService {
  private profiles: Map<string, EngagementProfile> = new Map();
  private onPersist?: (profilesObj: Record<string, EngagementProfile>, updatedProfile?: EngagementProfile) => void;

  constructor(options?: {
    initialProfiles?: Record<string, EngagementProfile>;
    onPersist?: (profilesObj: Record<string, EngagementProfile>, updatedProfile?: EngagementProfile) => void;
  }) {
    this.onPersist = options?.onPersist;
    if (options?.initialProfiles) {
      for (const [uid, p] of Object.entries(options.initialProfiles)) {
        this.profiles.set(uid, p);
      }
    }
  }

  private persist(updatedProfile?: EngagementProfile) {
    if (!this.onPersist) return;
    const out: Record<string, EngagementProfile> = {};
    this.profiles.forEach((v, k) => {
      out[k] = v;
    });
    this.onPersist(out, updatedProfile);
  }

  getOrCreateProfile(userId: string): EngagementProfile {
    const today = getUtcDateString();
    let profile = this.profiles.get(userId);
    if (!profile) {
      profile = {
        userId,
        streakDays: 0,
        bestStreak: 0,
        lastCheckInDate: null,
        xp: 0,
        level: 1,
        tier: 'Explorador',
        totalCheckIns: 0,
        missionsDate: today,
        missions: createFreshDailyMissions(),
        updatedAt: Date.now()
      };
      this.profiles.set(userId, profile);
      this.persist(profile);
      return profile;
    }

    // Reset daily missions cleanly at UTC day rollover
    if (profile.missionsDate !== today) {
      profile.missionsDate = today;
      profile.missions = createFreshDailyMissions();
      profile.updatedAt = Date.now();
      this.persist(profile);
    }

    const levelMeta = computeLevelAndTier(profile.xp);
    profile.level = levelMeta.level;
    profile.tier = levelMeta.tier;
    return profile;
  }

  canCheckInToday(profile: EngagementProfile): boolean {
    const today = getUtcDateString();
    return profile.lastCheckInDate !== today;
  }

  getCheckInRewardPreview(profile: EngagementProfile): { dayIndex: number; coins: number; xp: number; alreadyClaimedToday: boolean } {
    const today = getUtcDateString();
    const yesterday = getYesterdayUtcDateString();
    const alreadyClaimedToday = profile.lastCheckInDate === today;
    const effectiveStreak =
      alreadyClaimedToday
        ? profile.streakDays
        : profile.lastCheckInDate === yesterday
        ? profile.streakDays + 1
        : 1;
    const dayIdx = ((Math.max(1, effectiveStreak) - 1) % DAILY_STREAK_COINS.length);
    return {
      dayIndex: dayIdx + 1,
      coins: DAILY_STREAK_COINS[dayIdx],
      xp: DAILY_STREAK_XP[dayIdx],
      alreadyClaimedToday
    };
  }

  performDailyCheckIn(userId: string): {
    success: boolean;
    error?: string;
    code?: 'ALREADY_CHECKED_IN';
    profile: EngagementProfile;
    coinsGranted: number;
    xpGranted: number;
    dayIndex: number;
  } {
    const profile = this.getOrCreateProfile(userId);
    const today = getUtcDateString();
    const yesterday = getYesterdayUtcDateString();

    if (profile.lastCheckInDate === today) {
      return {
        success: false,
        code: 'ALREADY_CHECKED_IN',
        error: 'Ya reclamaste tu Pulso Diario de hoy. ¡Vuelve mañana para mantener tu racha!',
        profile,
        coinsGranted: 0,
        xpGranted: 0,
        dayIndex: ((Math.max(1, profile.streakDays) - 1) % DAILY_STREAK_COINS.length) + 1
      };
    }

    const nextStreak = profile.lastCheckInDate === yesterday ? profile.streakDays + 1 : 1;
    const idx = (nextStreak - 1) % DAILY_STREAK_COINS.length;
    const coinsGranted = DAILY_STREAK_COINS[idx];
    const xpGranted = DAILY_STREAK_XP[idx];

    profile.streakDays = nextStreak;
    profile.bestStreak = Math.max(profile.bestStreak, nextStreak);
    profile.lastCheckInDate = today;
    profile.totalCheckIns += 1;
    profile.xp += xpGranted;
    const levelMeta = computeLevelAndTier(profile.xp);
    profile.level = levelMeta.level;
    profile.tier = levelMeta.tier;
    profile.updatedAt = Date.now();

    this.persist(profile);
    return {
      success: true,
      profile,
      coinsGranted,
      xpGranted,
      dayIndex: idx + 1
    };
  }

  recordActionProgress(userId: string, missionKey: EngagementMissionKey, amount = 1): EngagementProfile | null {
    if (!userId || userId === 'system' || userId.startsWith('viewer_')) return null;
    const profile = this.getOrCreateProfile(userId);
    const mission = profile.missions.find((m) => m.id === missionKey);
    if (!mission) return profile;

    if (mission.progress < mission.target) {
      mission.progress = Math.min(mission.target, mission.progress + Math.max(1, Math.floor(amount)));
      profile.updatedAt = Date.now();
      this.persist(profile);
    }
    return profile;
  }

  claimMissionReward(userId: string, missionId: EngagementMissionKey): {
    success: boolean;
    error?: string;
    code?: 'NOT_FOUND' | 'INCOMPLETE' | 'ALREADY_CLAIMED';
    profile: EngagementProfile;
    coinsGranted: number;
    xpGranted: number;
  } {
    const profile = this.getOrCreateProfile(userId);
    const mission = profile.missions.find((m) => m.id === missionId);
    if (!mission) {
      return { success: false, code: 'NOT_FOUND', error: 'Misión diaria no encontrada.', profile, coinsGranted: 0, xpGranted: 0 };
    }
    if (mission.claimed) {
      return { success: false, code: 'ALREADY_CLAIMED', error: 'Ya reclamaste la recompensa de esta misión hoy.', profile, coinsGranted: 0, xpGranted: 0 };
    }
    if (mission.progress < mission.target) {
      return {
        success: false,
        code: 'INCOMPLETE',
        error: `Misión aún incompleta (${mission.progress}/${mission.target}).`,
        profile,
        coinsGranted: 0,
        xpGranted: 0
      };
    }

    mission.claimed = true;
    profile.xp += mission.rewardXp;
    const levelMeta = computeLevelAndTier(profile.xp);
    profile.level = levelMeta.level;
    profile.tier = levelMeta.tier;
    profile.updatedAt = Date.now();
    this.persist(profile);

    return {
      success: true,
      profile,
      coinsGranted: mission.rewardCoins,
      xpGranted: mission.rewardXp
    };
  }

  getAllProfiles(): EngagementProfile[] {
    return Array.from(this.profiles.values());
  }

  buildEnrichedProfile(userId: string) {
    const profile = this.getOrCreateProfile(userId);
    const meta = computeLevelAndTier(profile.xp);
    const checkInPreview = this.getCheckInRewardPreview(profile);
    return {
      ...profile,
      currentLevelBaseXp: meta.currentLevelBaseXp,
      nextLevelXp: meta.nextLevelXp,
      canCheckInToday: !checkInPreview.alreadyClaimedToday,
      nextCheckInReward: checkInPreview,
      streakScheduleCoins: DAILY_STREAK_COINS
    };
  }
}
