import { PostgresService, getPostgresPool } from './postgres.ts';
import pg from 'pg';

export interface UserEntity {
  id: string;
  phoneNumber: string;
  displayName: string;
  username?: string;
  bio?: string;
  avatarUrl?: string;
  isOnline: boolean;
  lastSeen: number;
  fcmToken?: string;
  createdAt: number;
}

export interface SessionEntity {
  id: string;
  userId: string;
  token: string;
  deviceName: string;
  deviceId?: string;
  platform: string;
  ipAddress?: string;
  createdAt: number;
  lastActive: number;
  expiresAt: number;
  isRevoked: boolean;
}

export interface ConversationEntity {
  id: string;
  type: 'direct' | 'group' | 'channel';
  title?: string;
  avatarUrl?: string;
  isChannel?: boolean;
  isBusiness?: boolean;
  isSavedMessages?: boolean;
  isPinned?: boolean;
  disappearingDurationSeconds?: number;
  lastMessageText?: string;
  lastMessageTime?: number;
  createdAt: number;
  updatedAt: number;
  participantIds: string[];
}

export interface MessageEntity {
  id: string;
  conversationId: string;
  senderId: string;
  senderName?: string;
  senderAvatar?: string;
  text: string; // Ciphertext in E2EE
  messageType: string;
  mediaUrl?: string;
  fileName?: string;
  fileSize?: number;
  status: 'sending' | 'sent' | 'delivered' | 'read';
  disappearingAfterTimestamp?: number;
  timestamp: number;
}

export class NakeicRepository {
  private pool: pg.Pool;
  private isPgAvailable: boolean = false;

  constructor() {
    this.pool = getPostgresPool();
  }

  async initialize(): Promise<boolean> {
    try {
      const client = await this.pool.connect();
      try {
        const res = await client.query('SELECT 1');
        this.isPgAvailable = res.rows.length > 0;
        return this.isPgAvailable;
      } finally {
        client.release();
      }
    } catch {
      this.isPgAvailable = false;
      return false;
    }
  }

  isAvailable(): boolean {
    return this.isPgAvailable;
  }

  // --- Users ---
  async findUserById(id: string): Promise<UserEntity | null> {
    if (!this.isPgAvailable) return null;
    const res = await this.pool.query('SELECT * FROM users WHERE id = $1', [id]);
    if (res.rows.length === 0) return null;
    const r = res.rows[0];
    return {
      id: r.id,
      phoneNumber: r.phone_number,
      displayName: r.display_name,
      username: r.username,
      bio: r.bio,
      avatarUrl: r.avatar_url,
      isOnline: r.is_online,
      lastSeen: Number(r.last_seen),
      createdAt: Number(r.created_at)
    };
  }

  async findUserByPhone(phone: string): Promise<UserEntity | null> {
    if (!this.isPgAvailable) return null;
    const clean = phone.replace(/[\s\-\(\)\+]/g, '');
    const res = await this.pool.query(
      "SELECT * FROM users WHERE regexp_replace(phone_number, '[^0-9]', '', 'g') = $1",
      [clean]
    );
    if (res.rows.length === 0) return null;
    const r = res.rows[0];
    return {
      id: r.id,
      phoneNumber: r.phone_number,
      displayName: r.display_name,
      username: r.username,
      bio: r.bio,
      avatarUrl: r.avatar_url,
      isOnline: r.is_online,
      lastSeen: Number(r.last_seen),
      createdAt: Number(r.created_at)
    };
  }

  async saveUser(user: UserEntity): Promise<void> {
    if (!this.isPgAvailable) return;
    await this.pool.query(
      `INSERT INTO users (id, phone_number, display_name, username, bio, avatar_url, is_online, last_seen, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         username = EXCLUDED.username,
         bio = EXCLUDED.bio,
         avatar_url = EXCLUDED.avatar_url,
         is_online = EXCLUDED.is_online,
         last_seen = EXCLUDED.last_seen`,
      [
        user.id,
        user.phoneNumber,
        user.displayName,
        user.username || null,
        user.bio || '',
        user.avatarUrl || null,
        user.isOnline,
        user.lastSeen,
        user.createdAt
      ]
    );
  }

  // --- Sessions ---
  async saveSession(sess: SessionEntity): Promise<void> {
    if (!this.isPgAvailable) return;
    await this.pool.query(
      `INSERT INTO sessions (id, user_id, token_hash, device_name, device_id, platform, ip_address, created_at, last_active, expires_at, is_revoked)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (id) DO UPDATE SET
         last_active = EXCLUDED.last_active,
         is_revoked = EXCLUDED.is_revoked`,
      [
        sess.id,
        sess.userId,
        sess.token,
        sess.deviceName,
        sess.deviceId || null,
        sess.platform,
        sess.ipAddress || null,
        sess.createdAt,
        sess.lastActive,
        sess.expiresAt,
        sess.isRevoked
      ]
    );
  }

  async findSessionByToken(token: string): Promise<SessionEntity | null> {
    if (!this.isPgAvailable) return null;
    const res = await this.pool.query(
      'SELECT * FROM sessions WHERE token_hash = $1 AND is_revoked = false AND expires_at > $2',
      [token, Date.now()]
    );
    if (res.rows.length === 0) return null;
    const r = res.rows[0];
    return {
      id: r.id,
      userId: r.user_id,
      token: r.token_hash,
      deviceName: r.device_name,
      deviceId: r.device_id,
      platform: r.platform,
      ipAddress: r.ip_address,
      createdAt: Number(r.created_at),
      lastActive: Number(r.last_active),
      expiresAt: Number(r.expires_at),
      isRevoked: r.is_revoked
    };
  }

  async revokeSession(sessionId: string, userId: string): Promise<boolean> {
    if (!this.isPgAvailable) return false;
    const res = await this.pool.query(
      'UPDATE sessions SET is_revoked = true WHERE id = $1 AND user_id = $2',
      [sessionId, userId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  // --- Conversations & Messages ---
  async saveMessage(msg: MessageEntity): Promise<void> {
    if (!this.isPgAvailable) return;
    await this.pool.query(
      `INSERT INTO messages (id, conversation_id, sender_id, sender_name, sender_avatar, text, message_type, media_url, file_name, file_size, status, disappearing_after_timestamp, timestamp)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       ON CONFLICT (id) DO UPDATE SET
         status = EXCLUDED.status`,
      [
        msg.id,
        msg.conversationId,
        msg.senderId,
        msg.senderName || '',
        msg.senderAvatar || null,
        msg.text,
        msg.messageType || 'text',
        msg.mediaUrl || null,
        msg.fileName || null,
        msg.fileSize || null,
        msg.status,
        msg.disappearingAfterTimestamp || null,
        msg.timestamp
      ]
    );
  }

  async getMessages(conversationId: string, limit: number = 50, before?: number): Promise<MessageEntity[]> {
    if (!this.isPgAvailable) return [];
    let query = 'SELECT * FROM messages WHERE conversation_id = $1';
    const params: any[] = [conversationId];

    if (before) {
      params.push(before);
      query += ` AND timestamp < $${params.length}`;
    }

    params.push(limit);
    query += ` ORDER BY timestamp DESC LIMIT $${params.length}`;

    const res = await this.pool.query(query, params);
    return res.rows.reverse().map((r: any) => ({
      id: r.id,
      conversationId: r.conversation_id,
      senderId: r.sender_id,
      senderName: r.sender_name,
      senderAvatar: r.sender_avatar,
      text: r.text,
      messageType: r.message_type,
      mediaUrl: r.media_url,
      fileName: r.file_name,
      fileSize: Number(r.file_size || 0),
      status: r.status,
      disappearingAfterTimestamp: r.disappearing_after_timestamp ? Number(r.disappearing_after_timestamp) : undefined,
      timestamp: Number(r.timestamp)
    }));
  }

  // --- Wallets & Financial Ledger ---
  async upsertWallet(wallet: {
    userId: string;
    coinsBalance: number;
    creatorDiamonds: number;
    pendingPayoutCents: number;
    kycStatus: string;
    updatedAt: number;
  }): Promise<void> {
    if (!this.isPgAvailable) return;
    await this.pool.query(
      `INSERT INTO wallets (user_id, coins_balance, creator_diamonds, pending_payout_cents, kyc_status, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id) DO UPDATE SET
         coins_balance = EXCLUDED.coins_balance,
         creator_diamonds = EXCLUDED.creator_diamonds,
         pending_payout_cents = EXCLUDED.pending_payout_cents,
         kyc_status = EXCLUDED.kyc_status,
         updated_at = EXCLUDED.updated_at`,
      [wallet.userId, wallet.coinsBalance, wallet.creatorDiamonds, wallet.pendingPayoutCents, wallet.kycStatus, wallet.updatedAt]
    );
  }

  async saveLiveStreamSummary(stream: {
    id: string;
    hostId: string;
    title: string;
    description?: string;
    category: string;
    coverUrl?: string;
    sourceMode: string;
    joinPolicy: string;
    commentsEnabled: boolean;
    qualityPreset: string;
    status: string;
    startedAt: number;
    endedAt?: number;
    durationSeconds?: number;
    peakViewers: number;
    likesCount: number;
    giftsCount: number;
    earnedCoins: number;
  }): Promise<void> {
    if (!this.isPgAvailable) return;
    await this.pool.query(
      `INSERT INTO live_streams (
         id, host_id, title, description, category, cover_url, source_mode, join_policy,
         comments_enabled, quality_preset, status, started_at, ended_at, duration_seconds,
         peak_viewers, likes_count, gifts_count, earned_coins
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
       ON CONFLICT (id) DO UPDATE SET
         status = EXCLUDED.status,
         ended_at = EXCLUDED.ended_at,
         duration_seconds = EXCLUDED.duration_seconds,
         peak_viewers = EXCLUDED.peak_viewers,
         likes_count = EXCLUDED.likes_count,
         gifts_count = EXCLUDED.gifts_count,
         earned_coins = EXCLUDED.earned_coins`,
      [
        stream.id, stream.hostId, stream.title, stream.description || '', stream.category,
        stream.coverUrl || null, stream.sourceMode, stream.joinPolicy, stream.commentsEnabled,
        stream.qualityPreset, stream.status, stream.startedAt, stream.endedAt || null,
        stream.durationSeconds || 0, stream.peakViewers, stream.likesCount,
        stream.giftsCount, stream.earnedCoins
      ]
    );
  }

  async recordModerationLog(log: {
    id: string;
    roomId: string;
    actorUserId: string;
    targetUserId?: string;
    action: string;
    reason?: string;
    durationSeconds?: number;
    createdAt: number;
  }): Promise<void> {
    if (!this.isPgAvailable) return;
    await this.pool.query(
      `INSERT INTO live_moderation_logs (id, room_id, actor_user_id, target_user_id, action, reason, duration_seconds, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO NOTHING`,
      [log.id, log.roomId, log.actorUserId, log.targetUserId || null, log.action, log.reason || null, log.durationSeconds || 0, log.createdAt]
    );
  }

  // --- Conversations + Participants Transactional Save ---
  async saveConversation(conv: ConversationEntity): Promise<void> {
    if (!this.isPgAvailable) return;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO conversations (id, type, title, avatar_url, is_channel, is_business, is_saved_messages, is_pinned, disappearing_duration_seconds, last_message_text, last_message_time, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           is_pinned = EXCLUDED.is_pinned,
           disappearing_duration_seconds = EXCLUDED.disappearing_duration_seconds,
           last_message_text = EXCLUDED.last_message_text,
           last_message_time = EXCLUDED.last_message_time,
           updated_at = EXCLUDED.updated_at`,
        [
          conv.id,
          conv.type,
          conv.title || null,
          conv.avatarUrl || null,
          !!conv.isChannel,
          !!conv.isBusiness,
          !!conv.isSavedMessages,
          !!conv.isPinned,
          conv.disappearingDurationSeconds || 0,
          conv.lastMessageText || '',
          conv.lastMessageTime || Date.now(),
          conv.createdAt,
          conv.updatedAt
        ]
      );
      for (const pid of conv.participantIds) {
        await client.query(
          `INSERT INTO conversation_participants (conversation_id, user_id, joined_at)
           VALUES ($1, $2, $3)
           ON CONFLICT (conversation_id, user_id) DO NOTHING`,
          [conv.id, pid, conv.createdAt]
        );
      }
      await client.query('COMMIT');
    } catch {
      await client.query('ROLLBACK').catch(() => {});
    } finally {
      client.release();
    }
  }

  // --- Statuses, Privacy, FCM & Reports ---
  async saveStatus(status: {
    id: string;
    userId: string;
    mediaUrl?: string;
    textCaption?: string;
    bgHex?: string;
    privacy: string;
    createdAt: number;
    expiresAt: number;
  }): Promise<void> {
    if (!this.isPgAvailable) return;
    await this.pool.query(
      `INSERT INTO statuses (id, user_id, media_url, text_caption, bg_hex, privacy, created_at, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (id) DO NOTHING`,
      [status.id, status.userId, status.mediaUrl || null, status.textCaption || null, status.bgHex || '#0077B6', status.privacy, status.createdAt, status.expiresAt]
    );
  }

  async savePrivacySettings(userId: string, s: {
    lastSeenVisibility: string;
    profilePhotoVisibility: string;
    readReceiptsEnabled: boolean;
    statusVisibility: string;
    disappearingDefaultSeconds: number;
  }): Promise<void> {
    if (!this.isPgAvailable) return;
    await this.pool.query(
      `INSERT INTO user_privacy_settings (user_id, last_seen_visibility, profile_photo_visibility, read_receipts_enabled, status_visibility, disappearing_default_seconds)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (user_id) DO UPDATE SET
         last_seen_visibility = EXCLUDED.last_seen_visibility,
         profile_photo_visibility = EXCLUDED.profile_photo_visibility,
         read_receipts_enabled = EXCLUDED.read_receipts_enabled,
         status_visibility = EXCLUDED.status_visibility,
         disappearing_default_seconds = EXCLUDED.disappearing_default_seconds`,
      [userId, s.lastSeenVisibility, s.profilePhotoVisibility, s.readReceiptsEnabled, s.statusVisibility, s.disappearingDefaultSeconds]
    );
  }

  async saveReport(r: {
    id: string;
    reporterId: string;
    targetType: string;
    targetId: string;
    reason: string;
    details?: string;
    status: string;
    createdAt: number;
  }): Promise<void> {
    if (!this.isPgAvailable) return;
    await this.pool.query(
      `INSERT INTO user_reports (id, reporter_id, target_type, target_id, reason, details, status, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (id) DO NOTHING`,
      [r.id, r.reporterId, r.targetType, r.targetId, r.reason, r.details || null, r.status, r.createdAt]
    );
  }

  async saveDeviceFcmToken(userId: string, fcmToken: string, platform = 'android'): Promise<void> {
    if (!this.isPgAvailable) return;
    await this.pool.query(
      `INSERT INTO device_fcm_tokens (user_id, fcm_token, platform, updated_at)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (fcm_token) DO UPDATE SET
         user_id = EXCLUDED.user_id,
         updated_at = EXCLUDED.updated_at`,
      [userId, fcmToken, platform, Date.now()]
    );
  }

  // --- E2EE Key Bundles ---
  async saveE2eeBundle(bundle: {
    userId: string;
    algorithm: string;
    identityPublicKey: string;
    signedPreKey?: string;
    safetyFingerprint: string;
    updatedAt: number;
  }): Promise<void> {
    if (!this.isPgAvailable) return;
    await this.pool.query(
      `INSERT INTO e2ee_key_bundles (user_id, algorithm, identity_public_key, signed_pre_key, safety_fingerprint, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (user_id) DO UPDATE SET
         algorithm = EXCLUDED.algorithm,
         identity_public_key = EXCLUDED.identity_public_key,
         signed_pre_key = EXCLUDED.signed_pre_key,
         safety_fingerprint = EXCLUDED.safety_fingerprint,
         updated_at = EXCLUDED.updated_at`,
      [bundle.userId, bundle.algorithm, bundle.identityPublicKey, bundle.signedPreKey || null, bundle.safetyFingerprint, bundle.updatedAt]
    );
  }

  // --- Pulso Diario (Engagement, Streaks & Missions) ---
  async saveUserEngagement(p: {
    userId: string;
    streakDays: number;
    bestStreak: number;
    lastCheckInDate: string | null;
    xp: number;
    level: number;
    tier: string;
    totalCheckIns: number;
    missionsDate: string;
    missions: any[];
    updatedAt: number;
  }): Promise<void> {
    if (!this.isPgAvailable) return;
    await this.pool.query(
      `INSERT INTO user_engagement (
         user_id, streak_days, best_streak, last_check_in_date, xp, level, tier,
         total_check_ins, missions_date, missions_json, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11)
       ON CONFLICT (user_id) DO UPDATE SET
         streak_days = EXCLUDED.streak_days,
         best_streak = EXCLUDED.best_streak,
         last_check_in_date = EXCLUDED.last_check_in_date,
         xp = EXCLUDED.xp,
         level = EXCLUDED.level,
         tier = EXCLUDED.tier,
         total_check_ins = EXCLUDED.total_check_ins,
         missions_date = EXCLUDED.missions_date,
         missions_json = EXCLUDED.missions_json,
         updated_at = EXCLUDED.updated_at`,
      [
        p.userId,
        p.streakDays,
        p.bestStreak,
        p.lastCheckInDate,
        p.xp,
        p.level,
        p.tier,
        p.totalCheckIns,
        p.missionsDate,
        JSON.stringify(p.missions || []),
        p.updatedAt
      ]
    );
  }

  async saveLivePoll(poll: {
    id: string;
    roomId: string;
    hostId: string;
    question: string;
    options: any[];
    status: string;
    createdAt: number;
    closesAt: number;
  }): Promise<void> {
    if (!this.isPgAvailable) return;
    await this.pool.query(
      `INSERT INTO live_polls (id, room_id, host_id, question, options_json, status, created_at, closes_at)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8)
       ON CONFLICT (id) DO UPDATE SET
         options_json = EXCLUDED.options_json,
         status = EXCLUDED.status`,
      [poll.id, poll.roomId, poll.hostId, poll.question, JSON.stringify(poll.options || []), poll.status, poll.createdAt, poll.closesAt]
    );
  }

  async saveLiveCoinDrop(drop: {
    id: string;
    roomId: string;
    sponsorUserId: string;
    sponsorName: string;
    totalCoins: number;
    remainingCoins: number;
    totalSlots: number;
    claimedCount: number;
    status: string;
    createdAt: number;
    expiresAt: number;
  }): Promise<void> {
    if (!this.isPgAvailable) return;
    await this.pool.query(
      `INSERT INTO live_coin_drops (
         id, room_id, sponsor_user_id, sponsor_name, total_coins, remaining_coins,
         total_slots, claimed_count, status, created_at, expires_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (id) DO UPDATE SET
         remaining_coins = EXCLUDED.remaining_coins,
         claimed_count = EXCLUDED.claimed_count,
         status = EXCLUDED.status`,
      [
        drop.id,
        drop.roomId,
        drop.sponsorUserId,
        drop.sponsorName,
        drop.totalCoins,
        drop.remainingCoins,
        drop.totalSlots,
        drop.claimedCount,
        drop.status,
        drop.createdAt,
        drop.expiresAt
      ]
    );
  }
}

export const nakeicRepository = new NakeicRepository();
