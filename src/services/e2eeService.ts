// NAKEIC Client WebCrypto E2EE Engine (ECDH P-256 + HKDF-SHA256 + AES-256-GCM + 60-Digit Safety Number)

export interface StoredE2eeIdentity {
  userId: string;
  publicJwk: JsonWebKey;
  privateJwk: JsonWebKey;
  signedPreKey: string;
  safetyFingerprint: string;
  updatedAt: number;
}

const STORAGE_PREFIX = 'nakeic_e2ee_identity_';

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
  // Derive 12 deterministic 5-digit blocks (60 digits total)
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

export async function ensureClientE2eeIdentity(userId: string, token?: string): Promise<StoredE2eeIdentity | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle || !userId) return null;

  const key = `${STORAGE_PREFIX}${userId}`;
  let identity: StoredE2eeIdentity | null = null;
  try {
    const raw = localStorage.getItem(key);
    if (raw) identity = JSON.parse(raw);
  } catch {
    identity = null;
  }

  if (!identity) {
    const pair = await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveKey', 'deriveBits']
    );
    const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
    const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    const preKeyBytes = crypto.getRandomValues(new Uint8Array(32));
    const signedPreKey = toBase64(preKeyBytes);
    const safetyFingerprint = await computeFingerprintHex(JSON.stringify(publicJwk));

    identity = {
      userId,
      publicJwk,
      privateJwk,
      signedPreKey,
      safetyFingerprint,
      updatedAt: Date.now()
    };
    try {
      localStorage.setItem(key, JSON.stringify(identity));
    } catch {
      // non-fatal
    }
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

export async function deriveAesGcmSharedKey(localPrivateJwk: JsonWebKey, peerPublicJwk: JsonWebKey, conversationId: string): Promise<CryptoKey> {
  const privKey = await crypto.subtle.importKey(
    'jwk',
    localPrivateJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );
  const pubKey = await crypto.subtle.importKey(
    'jwk',
    peerPublicJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const sharedBits = await crypto.subtle.deriveBits({ name: 'ECDH', public: pubKey }, privKey, 256);
  const hkdfKey = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(32),
      info: new TextEncoder().encode(`NAKEIC_E2EE_CHAT:${conversationId}`)
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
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
    if (!parsed || parsed.alg !== 'NAKEIC-DR-P256-AESGCM') return null;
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
