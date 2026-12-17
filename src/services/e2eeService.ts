// NAKEIC End-to-End Encryption (E2EE) Protocol Engine
// Chat: ECDH P-256 + HKDF-SHA256 + AES-256-GCM + 60-Digit Safety Number
// Calls: Ephemeral ECDH P-256 Key Exchange + SAS Verification + AES-256-GCM WebRTC Media Frame Encryption

export interface StoredE2eeIdentity {
  userId: string;
  publicJwk: JsonWebKey;
  privateJwk: JsonWebKey;
  signedPreKey: string;
  safetyFingerprint: string;
  updatedAt: number;
}

export interface DecryptedMessageContent {
  text: string;
  mediaUrl?: string;
  fileName?: string;
  fileSize?: string;
  replyToText?: string;
  decrypted: boolean;
  wasEncrypted: boolean;
}

const STORAGE_PREFIX = 'nakeic_e2ee_identity_';
const NKE2_MAGIC = new Uint8Array([0x4e, 0x4b, 0x45, 0x32]); // "NKE2"
const SAS_EMOJIS = ['🔐', '🛡️', '⚡', '🌊', '🔮', '🛰️', '🧬', '💎', '🔑', '🌙', '☀️', '🦅', '🧭', '⚓', '🔔', '💠'];

function toBase64(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function compactPublicJwk(jwk: JsonWebKey): JsonWebKey {
  return {
    kty: jwk.kty || 'EC',
    crv: jwk.crv || 'P-256',
    x: jwk.x,
    y: jwk.y
  };
}

export function parsePublicJwk(raw?: string | JsonWebKey | null): JsonWebKey | null {
  if (!raw) return null;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (parsed && parsed.kty === 'EC' && parsed.crv === 'P-256' && typeof parsed.x === 'string' && typeof parsed.y === 'string') {
      return compactPublicJwk(parsed);
    }
    return null;
  } catch {
    return null;
  }
}

export async function computeFingerprintHex(publicKeyStr: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(publicKeyStr));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function formatSafetyNumberFromHashes(localHex: string, peerHex: string): Promise<string> {
  const sorted = [localHex, peerHex].sort().join(':NAKEIC_E2EE_V1:');
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sorted))
  );
  const blocks: string[] = [];
  for (let i = 0; i < 12; i++) {
    const a = digest[(i * 2) % digest.length];
    const b = digest[(i * 2 + 1) % digest.length];
    const c = digest[(i + 7) % digest.length];
    const num = ((a << 16) | (b << 8) | c) % 100000;
    blocks.push(String(num).padStart(5, '0'));
  }
  return blocks.join(' ');
}

export function getCachedE2eeIdentity(userId?: string, firebaseUid?: string): StoredE2eeIdentity | null {
  if (typeof window === 'undefined') return null;
  const candidates = [userId, firebaseUid].filter((v): v is string => Boolean(v));
  for (const id of candidates) {
    try {
      const raw = localStorage.getItem(`${STORAGE_PREFIX}${id}`);
      if (raw) {
        const parsed = JSON.parse(raw) as StoredE2eeIdentity;
        if (parsed?.publicJwk && parsed?.privateJwk && parsed?.safetyFingerprint) {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
  }
  return null;
}

export async function ensureClientE2eeIdentity(
  userId: string,
  token?: string,
  firebaseUid?: string
): Promise<StoredE2eeIdentity | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle || (!userId && !firebaseUid)) return null;

  let identity = getCachedE2eeIdentity(userId, firebaseUid);

  if (!identity) {
    const pair = await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveKey', 'deriveBits']
    );
    const fullPub = await crypto.subtle.exportKey('jwk', pair.publicKey);
    const publicJwk = compactPublicJwk(fullPub);
    const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    const preKeyBytes = crypto.getRandomValues(new Uint8Array(32));
    const signedPreKey = toBase64(preKeyBytes);
    const safetyFingerprint = await computeFingerprintHex(JSON.stringify(publicJwk));

    identity = {
      userId: userId || firebaseUid || '',
      publicJwk,
      privateJwk,
      signedPreKey,
      safetyFingerprint,
      updatedAt: Date.now()
    };
  } else {
    // Normalize publicJwk to compact form & ensure fingerprint is consistent
    const normalizedPub = compactPublicJwk(identity.publicJwk);
    const expectedFp = await computeFingerprintHex(JSON.stringify(normalizedPub));
    identity = {
      ...identity,
      publicJwk: normalizedPub,
      safetyFingerprint: expectedFp
    };
  }

  // Persist under both local userId and firebaseUid so lookups always hit the exact same keypair
  try {
    if (userId) localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(identity));
    if (firebaseUid) localStorage.setItem(`${STORAGE_PREFIX}${firebaseUid}`, JSON.stringify(identity));
  } catch {
    // non-fatal
  }

  if (token) {
    fetch('/api/e2ee/keys/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        identityPublicKey: JSON.stringify(identity.publicJwk),
        signedPreKey: identity.signedPreKey
      })
    }).catch(() => {});
  }

  return identity;
}

const derivedKeyCache = new Map<string, CryptoKey>();

export async function deriveAesGcmSharedKey(
  localPrivateJwk: JsonWebKey,
  peerPublicJwk: JsonWebKey,
  conversationId: string
): Promise<CryptoKey> {
  const normalizedPeer = compactPublicJwk(peerPublicJwk);
  const cacheKey = `${localPrivateJwk.x || ''}:${normalizedPeer.x || ''}:${normalizedPeer.y || ''}:${conversationId}`;
  const cached = derivedKeyCache.get(cacheKey);
  if (cached) return cached;

  const privKey = await crypto.subtle.importKey(
    'jwk',
    localPrivateJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );
  const pubKey = await crypto.subtle.importKey(
    'jwk',
    normalizedPeer,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const sharedBits = await crypto.subtle.deriveBits({ name: 'ECDH', public: pubKey }, privKey, 256);
  const hkdfKey = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
  const saltBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`NAKEIC_CHAT_SALT:${conversationId}`));
  const derived = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(saltBuf),
      info: new TextEncoder().encode(`NAKEIC_E2EE_CHAT:${conversationId}`)
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  derivedKeyCache.set(cacheKey, derived);
  return derived;
}

export function isE2eeEnvelope(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string' || !raw.startsWith('{')) return false;
  try {
    const parsed = JSON.parse(raw);
    return Boolean(
      parsed &&
        (parsed.alg === 'NAKEIC-DR-P256-AESGCM' || parsed.alg === 'NAKEIC-E2EE-AES256GCM' || parsed.alg === 'NAKEIC-E2EE-PREV') &&
        typeof parsed.iv === 'string' &&
        typeof parsed.ct === 'string'
    );
  } catch {
    return false;
  }
}

export async function encryptE2eePayload(plainText: string, aesKey: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    new TextEncoder().encode(plainText)
  );
  return JSON.stringify({
    v: 1,
    alg: 'NAKEIC-DR-P256-AESGCM',
    iv: toBase64(iv),
    ct: toBase64(encrypted)
  });
}

export async function decryptE2eePayload(envelopeJson: string, aesKey: CryptoKey): Promise<string | null> {
  try {
    const parsed = JSON.parse(envelopeJson);
    if (!parsed || !parsed.iv || !parsed.ct) return null;
    if (
      parsed.alg !== 'NAKEIC-DR-P256-AESGCM' &&
      parsed.alg !== 'NAKEIC-E2EE-AES256GCM' &&
      parsed.alg !== 'NAKEIC-E2EE-PREV'
    ) {
      return null;
    }
    const dec = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(parsed.iv) as BufferSource },
      aesKey,
      fromBase64(parsed.ct) as BufferSource
    );
    return new TextDecoder().decode(dec);
  } catch {
    return null;
  }
}

export async function encryptChatMessageE2ee(params: {
  conversationId: string;
  localPrivateJwk: JsonWebKey;
  localPublicJwk: JsonWebKey;
  peerPublicJwk: JsonWebKey;
  payload: {
    text: string;
    mediaUrl?: string;
    fileName?: string;
    fileSize?: string;
    replyToText?: string;
  };
}): Promise<{ envelope: string; encryptedPreview: string }> {
  const aesKey = await deriveAesGcmSharedKey(params.localPrivateJwk, params.peerPublicJwk, params.conversationId);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const innerJson = JSON.stringify(params.payload);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    new TextEncoder().encode(innerJson)
  );

  const envelope = JSON.stringify({
    v: 2,
    alg: 'NAKEIC-E2EE-AES256GCM',
    spub: compactPublicJwk(params.localPublicJwk),
    iv: toBase64(iv),
    ct: toBase64(encrypted)
  });

  // Compact encrypted preview for chat list (must stay <= 500 chars for Firestore directChats.lastMessageText)
  let encryptedPreview = '🔒 Mensaje cifrado E2EE';
  try {
    const previewPlain = (params.payload.text || 'Archivo cifrado').slice(0, 120);
    const prevIv = crypto.getRandomValues(new Uint8Array(12));
    const prevCt = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: prevIv },
      aesKey,
      new TextEncoder().encode(previewPlain)
    );
    const candidatePreview = JSON.stringify({
      v: 2,
      alg: 'NAKEIC-E2EE-PREV',
      spub: compactPublicJwk(params.localPublicJwk),
      iv: toBase64(prevIv),
      ct: toBase64(prevCt)
    });
    if (candidatePreview.length <= 490) {
      encryptedPreview = candidatePreview;
    }
  } catch {
    // keep fallback label
  }

  return { envelope, encryptedPreview };
}

export async function decryptChatMessageE2ee(params: {
  conversationId: string;
  rawText: string;
  localPrivateJwk?: JsonWebKey | null;
  localPublicJwk?: JsonWebKey | null;
  peerPublicJwk?: JsonWebKey | null;
}): Promise<DecryptedMessageContent> {
  if (!isE2eeEnvelope(params.rawText)) {
    return { text: params.rawText, decrypted: false, wasEncrypted: false };
  }
  if (!params.localPrivateJwk) {
    return {
      text: '🔒 Mensaje cifrado de extremo a extremo (llave local no disponible en este dispositivo).',
      decrypted: false,
      wasEncrypted: true
    };
  }

  let parsed: { v?: number; alg?: string; spub?: JsonWebKey; iv?: string; ct?: string };
  try {
    parsed = JSON.parse(params.rawText);
  } catch {
    return { text: params.rawText, decrypted: false, wasEncrypted: false };
  }

  const candidatePeerKeys: JsonWebKey[] = [];
  if (params.peerPublicJwk) candidatePeerKeys.push(params.peerPublicJwk);
  if (parsed.spub) {
    const parsedSpub = parsePublicJwk(parsed.spub);
    if (parsedSpub) candidatePeerKeys.push(parsedSpub);
  }
  if (params.localPublicJwk) candidatePeerKeys.push(params.localPublicJwk);

  for (const pubJwk of candidatePeerKeys) {
    try {
      const aesKey = await deriveAesGcmSharedKey(params.localPrivateJwk, pubJwk, params.conversationId);
      const plain = await decryptE2eePayload(params.rawText, aesKey);
      if (plain !== null) {
        if (parsed.alg === 'NAKEIC-E2EE-PREV' || parsed.v === 1) {
          return { text: plain, decrypted: true, wasEncrypted: true };
        }
        try {
          const inner = JSON.parse(plain);
          if (inner && typeof inner.text === 'string') {
            return {
              text: inner.text,
              mediaUrl: typeof inner.mediaUrl === 'string' ? inner.mediaUrl : undefined,
              fileName: typeof inner.fileName === 'string' ? inner.fileName : undefined,
              fileSize: typeof inner.fileSize === 'string' ? inner.fileSize : undefined,
              replyToText: typeof inner.replyToText === 'string' ? inner.replyToText : undefined,
              decrypted: true,
              wasEncrypted: true
            };
          }
        } catch {
          return { text: plain, decrypted: true, wasEncrypted: true };
        }
      }
    } catch {
      // try next key candidate
    }
  }

  return {
    text: '🔒 Mensaje cifrado E2EE (generado con una llave anterior).',
    decrypted: false,
    wasEncrypted: true
  };
}

// --- WebRTC Call Ephemeral ECDH + SAS Verification + AES-256-GCM Media Frame Encryption ---

export function isInsertableStreamsSupported(): boolean {
  if (typeof window === 'undefined' || typeof RTCRtpSender === 'undefined') return false;
  return 'createEncodedStreams' in (RTCRtpSender.prototype as unknown as Record<string, unknown>);
}

export async function generateEphemeralCallKeyPair(): Promise<{
  privateKey: CryptoKey;
  publicJwkStr: string;
}> {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const fullPub = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const compact = compactPublicJwk(fullPub);
  return {
    privateKey: pair.privateKey,
    publicJwkStr: JSON.stringify(compact)
  };
}

export async function deriveCallMediaKeyAndSas(params: {
  localPrivateKey: CryptoKey;
  localPublicJwkStr: string;
  peerPublicJwkStr: string;
  callId: string;
}): Promise<{ mediaAesKey: CryptoKey; sasCode: string }> {
  const peerJwk = parsePublicJwk(params.peerPublicJwkStr);
  if (!peerJwk) {
    throw new Error('Clave pública ECDH de llamada inválida.');
  }

  const peerPubKey = await crypto.subtle.importKey(
    'jwk',
    peerJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: peerPubKey },
    params.localPrivateKey,
    256
  );
  const hkdfKey = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey', 'deriveBits']);

  const [pubA, pubB] = [params.localPublicJwkStr, params.peerPublicJwkStr].sort();
  const contextSeed = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`NAKEIC_WEBRTC_E2EE_V1:${params.callId}:${pubA}:${pubB}`)
  );

  const mediaAesKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(contextSeed),
      info: new TextEncoder().encode('NAKEIC_WEBRTC_MEDIA_FRAME_AES256GCM')
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  const sasBits = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: new Uint8Array(contextSeed),
        info: new TextEncoder().encode('NAKEIC_WEBRTC_SAS_VERIFICATION')
      },
      hkdfKey,
      128
    )
  );

  const codeA = String(((sasBits[0] << 8) | sasBits[1]) % 1000).padStart(3, '0');
  const codeB = String(((sasBits[2] << 8) | sasBits[3]) % 1000).padStart(3, '0');
  const emojis = [
    SAS_EMOJIS[sasBits[4] % SAS_EMOJIS.length],
    SAS_EMOJIS[sasBits[5] % SAS_EMOJIS.length],
    SAS_EMOJIS[sasBits[6] % SAS_EMOJIS.length],
    SAS_EMOJIS[sasBits[7] % SAS_EMOJIS.length]
  ].join(' ');

  return {
    mediaAesKey,
    sasCode: `${codeA}-${codeB} · ${emojis}`
  };
}

export function attachE2eeSenderTransform(
  sender: RTCRtpSender,
  getKeyState: () => { enabled: boolean; key: CryptoKey | null; onFrameEncrypted?: () => void }
): boolean {
  const s = sender as unknown as {
    createEncodedStreams?: () => { readable: ReadableStream<any>; writable: WritableStream<any> };
  };
  if (typeof s.createEncodedStreams !== 'function') return false;

  try {
    const { readable, writable } = s.createEncodedStreams();
    let frameCounter = 0;

    const transformStream = new TransformStream({
      async transform(encodedFrame, controller) {
        const state = getKeyState();
        if (!state.enabled || !state.key) {
          controller.enqueue(encodedFrame);
          return;
        }

        const data = new Uint8Array(encodedFrame.data);
        const headerBytes = encodedFrame.type ? (encodedFrame.type === 'key' ? 10 : 3) : 1;
        if (data.byteLength <= headerBytes) {
          controller.enqueue(encodedFrame);
          return;
        }

        const iv = new Uint8Array(12);
        const view = new DataView(iv.buffer);
        frameCounter = (frameCounter + 1) >>> 0;
        view.setUint32(0, frameCounter);
        iv.set(crypto.getRandomValues(new Uint8Array(8)), 4);

        try {
          const plaintextSlice = data.slice(headerBytes);
          const encryptedBuf = await crypto.subtle.encrypt(
            {
              name: 'AES-GCM',
              iv,
              additionalData: data.slice(0, headerBytes)
            },
            state.key,
            plaintextSlice
          );
          const encryptedBytes = new Uint8Array(encryptedBuf);
          const out = new Uint8Array(headerBytes + encryptedBytes.byteLength + 12 + 4);
          out.set(data.slice(0, headerBytes), 0);
          out.set(encryptedBytes, headerBytes);
          out.set(iv, headerBytes + encryptedBytes.byteLength);
          out.set(NKE2_MAGIC, headerBytes + encryptedBytes.byteLength + 12);
          encodedFrame.data = out.buffer;
          state.onFrameEncrypted?.();
          controller.enqueue(encodedFrame);
        } catch {
          controller.enqueue(encodedFrame);
        }
      }
    });

    readable.pipeThrough(transformStream).pipeTo(writable).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

export function attachE2eeReceiverTransform(
  receiver: RTCRtpReceiver,
  getKeyState: () => { enabled: boolean; key: CryptoKey | null; onFrameDecrypted?: () => void }
): boolean {
  const r = receiver as unknown as {
    createEncodedStreams?: () => { readable: ReadableStream<any>; writable: WritableStream<any> };
  };
  if (typeof r.createEncodedStreams !== 'function') return false;

  try {
    const { readable, writable } = r.createEncodedStreams();

    const transformStream = new TransformStream({
      async transform(encodedFrame, controller) {
        const data = new Uint8Array(encodedFrame.data);
        const len = data.byteLength;
        const hasMagic =
          len > 16 &&
          data[len - 4] === NKE2_MAGIC[0] &&
          data[len - 3] === NKE2_MAGIC[1] &&
          data[len - 2] === NKE2_MAGIC[2] &&
          data[len - 1] === NKE2_MAGIC[3];

        if (!hasMagic) {
          controller.enqueue(encodedFrame);
          return;
        }

        const state = getKeyState();
        if (!state.key) {
          // Drop encrypted frames arriving milliseconds before key exchange completes
          return;
        }

        const headerBytes = encodedFrame.type ? (encodedFrame.type === 'key' ? 10 : 3) : 1;
        if (len <= headerBytes + 16) return;

        const iv = data.slice(len - 16, len - 4);
        const cipherSlice = data.slice(headerBytes, len - 16);

        try {
          const decryptedBuf = await crypto.subtle.decrypt(
            {
              name: 'AES-GCM',
              iv,
              additionalData: data.slice(0, headerBytes)
            },
            state.key,
            cipherSlice
          );
          const decBytes = new Uint8Array(decryptedBuf);
          const out = new Uint8Array(headerBytes + decBytes.byteLength);
          out.set(data.slice(0, headerBytes), 0);
          out.set(decBytes, headerBytes);
          encodedFrame.data = out.buffer;
          state.onFrameDecrypted?.();
          controller.enqueue(encodedFrame);
        } catch {
          // Drop frame if authentication tag fails
        }
      }
    });

    readable.pipeThrough(transformStream).pipeTo(writable).catch(() => {});
    return true;
  } catch {
    return false;
  }
}
