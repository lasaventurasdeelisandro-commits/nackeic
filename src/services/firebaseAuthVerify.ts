/**
 * Server-side Firebase Authentication ID Token Verifier
 * Uses Google's official public X.509 certificates + Node crypto RS256 verification.
 * Requires zero IAM permissions and works cleanly on any Starter/Enterprise Firebase project.
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

export interface VerifiedFirebaseIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
}

function getConfiguredProjectId(): string {
  if (process.env.FIREBASE_PROJECT_ID) {
    return process.env.FIREBASE_PROJECT_ID.trim();
  }
  const configPath = path.resolve(__dirname, '..', '..', 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      if (raw?.projectId) return String(raw.projectId).trim();
    } catch {
      // ignore
    }
  }
  return '';
}

function decodeBase64UrlJson(segment: string): any {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const raw = Buffer.from(padded, 'base64').toString('utf-8');
  return JSON.parse(raw);
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(GOOGLE_CERTS_URL, {
    signal: AbortSignal.timeout(8000)
  });
  if (!resp.ok) {
    throw new Error(`No se pudieron obtener certificados de verificación Google (HTTP ${resp.status}).`);
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = now + Math.max(60_000, maxAgeMs);
  return cachedCerts;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseIdentity> {
  const projectId = getConfiguredProjectId();
  if (!projectId) {
    throw new Error('Firebase projectId no configurado en el servidor.');
  }

  const parts = String(idToken || '').trim().split('.');
  if (parts.length !== 3) {
    throw new Error('Token Firebase inválido (formato JWT incorrecto).');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson(headerB64);
  const payload = decodeBase64UrlJson(payloadB64);

  if (header?.alg !== 'RS256' || typeof header?.kid !== 'string') {
    throw new Error('Algoritmo o clave de firma JWT no válida.');
  }

  const certs = await getGooglePublicCerts();
  let certPem = certs[header.kid];
  if (!certPem) {
    // Force refresh once in case Google rotated keys
    certsExpiresAt = 0;
    const freshCerts = await getGooglePublicCerts();
    certPem = freshCerts[header.kid];
  }
  if (!certPem) {
    throw new Error('Certificado público de firma Google no encontrado.');
  }

  const sigNorm = signatureB64.replace(/-/g, '+').replace(/_/g, '/');
  const sigPad = sigNorm + '='.repeat((4 - (sigNorm.length % 4)) % 4);
  const signatureBuf = Buffer.from(sigPad, 'base64');

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  if (!verifier.verify(certPem, signatureBuf)) {
    throw new Error('Firma criptográfica del token Firebase inválida.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIss = `https://securetoken.google.com/${projectId}`;

  if (payload?.aud !== projectId) {
    throw new Error('Audiencia del token Firebase no coincide con el proyecto NAKEIC.');
  }
  if (payload?.iss !== expectedIss) {
    throw new Error('Emisor del token Firebase inválido.');
  }
  if (typeof payload?.sub !== 'string' || !/^[a-zA-Z0-9_\-]{1,128}$/.test(payload.sub)) {
    throw new Error('Identificador UID del token inválido.');
  }
  if (typeof payload?.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('La sesión de Google/Firebase ha expirado. Vuelve a iniciar sesión.');
  }
  if (typeof payload?.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Fecha de emisión de token inválida.');
  }
  if (typeof payload?.auth_time !== 'number' || payload.auth_time > nowSec + 300) {
    throw new Error('Marca de tiempo auth_time inválida.');
  }
  if (payload?.email_verified !== true || typeof payload?.email !== 'string') {
    throw new Error('Tu cuenta debe tener un correo electrónico verificado.');
  }

  return {
    uid: payload.sub,
    email: payload.email.trim().toLowerCase(),
    emailVerified: true,
    name: typeof payload.name === 'string' ? payload.name.trim() : undefined,
    picture: typeof payload.picture === 'string' ? payload.picture.trim() : undefined
  };
}
