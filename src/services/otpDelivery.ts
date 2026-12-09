/**
 * NAKEIC Real SMS & Email OTP Delivery Service
 * Zero simulations: dispatches genuine verification codes to phones/emails
 * via FREE Android SIM Gateways (TextBee, httpSMS, SMS Gate), FREE Gmail/SMTP,
 * Brevo/Resend, or carrier APIs (Twilio, Vonage, custom HTTPS Webhook).
 */

import nodemailer from 'nodemailer';

export type OtpDeliveryProvider =
  | 'textbee_sms'
  | 'httpsms_sms'
  | 'smsgate_sms'
  | 'twilio_verify'
  | 'twilio_sms'
  | 'vonage_sms'
  | 'sms_webhook'
  | 'smtp_email'
  | 'resend_email'
  | 'brevo_email'
  | 'unconfigured';

export interface OtpProviderStatus {
  smsConfigured: boolean;
  emailConfigured: boolean;
  activeSmsProvider: OtpDeliveryProvider;
  activeEmailProvider: OtpDeliveryProvider;
}

export interface RealOtpDispatchResult {
  delivered: boolean;
  provider: OtpDeliveryProvider;
  externalId?: string;
  error?: string;
  code?: 'SMS_PROVIDER_NOT_CONFIGURED' | 'CARRIER_REJECTED' | 'NETWORK_ERROR' | 'INVALID_DESTINATION';
}

export function normalizePhoneToE164(rawPhone: string): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits || digits.length < 7 || digits.length > 15) return '';
  return `+${digits}`;
}

export function isValidEmail(rawEmail?: string): boolean {
  if (!rawEmail) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail.trim());
}

export function maskPhoneNumber(e164: string): string {
  const clean = e164.replace(/\s+/g, '');
  if (clean.length <= 5) return clean;
  return `${clean.slice(0, 4)}****${clean.slice(-2)}`;
}

export function getOtpProviderStatus(): OtpProviderStatus {
  const hasTextbee = Boolean(process.env.TEXTBEE_API_KEY);
  const hasHttpSms = Boolean(process.env.HTTPSMS_API_KEY && process.env.HTTPSMS_FROM_NUMBER);
  const hasSmsGate = Boolean(process.env.SMSGATE_USERNAME && process.env.SMSGATE_PASSWORD);

  const hasTwilioCreds = Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN);
  const hasTwilioVerify = hasTwilioCreds && Boolean(process.env.TWILIO_VERIFY_SERVICE_SID);
  const hasTwilioSms =
    hasTwilioCreds &&
    Boolean(process.env.TWILIO_FROM_NUMBER || process.env.TWILIO_MESSAGING_SERVICE_SID);
  const hasVonage = Boolean(process.env.VONAGE_API_KEY && process.env.VONAGE_API_SECRET);
  const hasWebhook = Boolean(process.env.OTP_WEBHOOK_URL);

  const activeSmsProvider: OtpDeliveryProvider = hasTextbee
    ? 'textbee_sms'
    : hasHttpSms
    ? 'httpsms_sms'
    : hasSmsGate
    ? 'smsgate_sms'
    : hasTwilioVerify
    ? 'twilio_verify'
    : hasTwilioSms
    ? 'twilio_sms'
    : hasVonage
    ? 'vonage_sms'
    : hasWebhook
    ? 'sms_webhook'
    : 'unconfigured';

  const hasSmtp = Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
  const activeEmailProvider: OtpDeliveryProvider = hasSmtp
    ? 'smtp_email'
    : process.env.BREVO_API_KEY
    ? 'brevo_email'
    : process.env.RESEND_API_KEY
    ? 'resend_email'
    : 'unconfigured';

  return {
    smsConfigured: activeSmsProvider !== 'unconfigured',
    emailConfigured: activeEmailProvider !== 'unconfigured',
    activeSmsProvider,
    activeEmailProvider
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function dispatchRealOtp(params: {
  phoneNumber: string;
  code: string;
  email?: string;
  preferredChannel?: 'sms' | 'email';
}): Promise<RealOtpDispatchResult> {
  const e164 = normalizePhoneToE164(params.phoneNumber);
  if (!e164) {
    return {
      delivered: false,
      provider: 'unconfigured',
      code: 'INVALID_DESTINATION',
      error: 'Número telefónico inválido para formato internacional E.164 (ej. +525512345678).'
    };
  }

  const status = getOtpProviderStatus();

  // Explicit Email channel if requested
  if (params.preferredChannel === 'email') {
    if (!isValidEmail(params.email)) {
      return {
        delivered: false,
        provider: 'unconfigured',
        code: 'INVALID_DESTINATION',
        error: 'Ingresa un correo electrónico válido para enviar tu código OTP.'
      };
    }
    if (status.emailConfigured) {
      return dispatchOtpEmail(params.email!.trim(), params.code);
    }
    return {
      delivered: false,
      provider: 'unconfigured',
      code: 'SMS_PROVIDER_NOT_CONFIGURED',
      error:
        'Para enviar códigos gratis por correo, configura SMTP_USER + SMTP_PASS (Gmail App Password) o BREVO_API_KEY / RESEND_API_KEY en Settings → Secrets.'
    };
  }

  const smsText = `Tu código de verificación NAKEIC es: ${params.code}. Vence en 5 minutos. No lo compartas.`;

  // 1. TextBee FREE Open-Source Android SIM Gateway (no credit card required)
  if (status.activeSmsProvider === 'textbee_sms') {
    const apiKey = process.env.TEXTBEE_API_KEY!;
    const deviceId = process.env.TEXTBEE_DEVICE_ID?.trim();
    const url = deviceId
      ? `https://api.textbee.dev/api/v1/gateway/devices/${encodeURIComponent(deviceId)}/send-sms`
      : 'https://api.textbee.dev/api/v1/gateway/send-sms';
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          recipients: [e164],
          message: smsText
        }),
        signal: AbortSignal.timeout(9000)
      });
      const data: any = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return {
          delivered: false,
          provider: 'textbee_sms',
          code: 'CARRIER_REJECTED',
          error: data?.message || data?.error || `TextBee rechazó el envío (HTTP ${resp.status}).`
        };
      }
      return {
        delivered: true,
        provider: 'textbee_sms',
        externalId: data?.data?._id || data?.id
      };
    } catch (err: any) {
      return {
        delivered: false,
        provider: 'textbee_sms',
        code: 'NETWORK_ERROR',
        error: `Error conectando con TextBee: ${err?.message || 'timeout'}`
      };
    }
  }

  // 2. httpSMS FREE Open-Source Android SIM Gateway (no credit card required)
  if (status.activeSmsProvider === 'httpsms_sms') {
    const apiKey = process.env.HTTPSMS_API_KEY!;
    const fromE164 = normalizePhoneToE164(process.env.HTTPSMS_FROM_NUMBER || '');
    if (!fromE164) {
      return {
        delivered: false,
        provider: 'httpsms_sms',
        code: 'SMS_PROVIDER_NOT_CONFIGURED',
        error: 'HTTPSMS_FROM_NUMBER debe tener formato internacional (+código y número).'
      };
    }
    try {
      const resp = await fetch('https://api.httpsms.com/v1/messages/send', {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          from: fromE164,
          to: e164,
          content: smsText
        }),
        signal: AbortSignal.timeout(9000)
      });
      const data: any = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return {
          delivered: false,
          provider: 'httpsms_sms',
          code: 'CARRIER_REJECTED',
          error: data?.message || `httpSMS rechazó el envío (HTTP ${resp.status}).`
        };
      }
      return {
        delivered: true,
        provider: 'httpsms_sms',
        externalId: data?.data?.id
      };
    } catch (err: any) {
      return {
        delivered: false,
        provider: 'httpsms_sms',
        code: 'NETWORK_ERROR',
        error: `Error conectando con httpSMS: ${err?.message || 'timeout'}`
      };
    }
  }

  // 3. SMS Gate (sms-gate.app) FREE Open-Source Android SIM Gateway
  if (status.activeSmsProvider === 'smsgate_sms') {
    const username = process.env.SMSGATE_USERNAME!;
    const password = process.env.SMSGATE_PASSWORD!;
    const endpoint = (process.env.SMSGATE_URL || 'https://api.sms-gate.app/3rdparty/v1/message').trim();
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(endpoint);
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        throw new Error('Protocolo inválido');
      }
    } catch {
      return {
        delivered: false,
        provider: 'smsgate_sms',
        code: 'SMS_PROVIDER_NOT_CONFIGURED',
        error: 'SMSGATE_URL configurada tiene formato inválido.'
      };
    }
    try {
      const resp = await fetch(parsedUrl.toString(), {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          textMessage: { text: smsText },
          phoneNumbers: [e164]
        }),
        signal: AbortSignal.timeout(9000)
      });
      const data: any = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return {
          delivered: false,
          provider: 'smsgate_sms',
          code: 'CARRIER_REJECTED',
          error: data?.message || `SMS Gate rechazó el envío (HTTP ${resp.status}).`
        };
      }
      return {
        delivered: true,
        provider: 'smsgate_sms',
        externalId: data?.id
      };
    } catch (err: any) {
      return {
        delivered: false,
        provider: 'smsgate_sms',
        code: 'NETWORK_ERROR',
        error: `Error conectando con SMS Gate: ${err?.message || 'timeout'}`
      };
    }
  }

  // 4. Twilio Verify API
  if (status.activeSmsProvider === 'twilio_verify') {
    const sid = process.env.TWILIO_ACCOUNT_SID!;
    const authToken = process.env.TWILIO_AUTH_TOKEN!;
    const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID!;
    try {
      const form = new URLSearchParams({
        To: e164,
        Channel: 'sms',
        Locale: 'es'
      });
      const resp = await fetch(
        `https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/Verifications`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${Buffer.from(`${sid}:${authToken}`).toString('base64')}`,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: form.toString(),
          signal: AbortSignal.timeout(9000)
        }
      );
      const data: any = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return {
          delivered: false,
          provider: 'twilio_verify',
          code: 'CARRIER_REJECTED',
          error: data?.message || `Twilio Verify rechazó el envío (HTTP ${resp.status}).`
        };
      }
      return {
        delivered: true,
        provider: 'twilio_verify',
        externalId: data?.sid
      };
    } catch (err: any) {
      return {
        delivered: false,
        provider: 'twilio_verify',
        code: 'NETWORK_ERROR',
        error: `Error conectando con Twilio Verify: ${err?.message || 'timeout'}`
      };
    }
  }

  // 5. Twilio Programmable SMS API
  if (status.activeSmsProvider === 'twilio_sms') {
    const sid = process.env.TWILIO_ACCOUNT_SID!;
    const authToken = process.env.TWILIO_AUTH_TOKEN!;
    const fromNumber = process.env.TWILIO_FROM_NUMBER;
    const messagingSid = process.env.TWILIO_MESSAGING_SERVICE_SID;

    try {
      const form = new URLSearchParams({
        To: e164,
        Body: smsText
      });
      if (messagingSid) form.set('MessagingServiceSid', messagingSid);
      else if (fromNumber) form.set('From', fromNumber);

      const resp = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${Buffer.from(`${sid}:${authToken}`).toString('base64')}`,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: form.toString(),
          signal: AbortSignal.timeout(9000)
        }
      );
      const data: any = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return {
          delivered: false,
          provider: 'twilio_sms',
          code: 'CARRIER_REJECTED',
          error: data?.message || `Twilio SMS rechazó el envío (HTTP ${resp.status}).`
        };
      }
      return {
        delivered: true,
        provider: 'twilio_sms',
        externalId: data?.sid
      };
    } catch (err: any) {
      return {
        delivered: false,
        provider: 'twilio_sms',
        code: 'NETWORK_ERROR',
        error: `Error conectando con Twilio SMS: ${err?.message || 'timeout'}`
      };
    }
  }

  // 6. Vonage / Nexmo SMS API
  if (status.activeSmsProvider === 'vonage_sms') {
    try {
      const resp = await fetch('https://rest.nexmo.com/sms/json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: process.env.VONAGE_API_KEY,
          api_secret: process.env.VONAGE_API_SECRET,
          from: process.env.VONAGE_FROM || 'NAKEIC',
          to: e164.replace(/\D/g, ''),
          text: `Tu codigo NAKEIC es: ${params.code}. Valido por 5 minutos.`
        }),
        signal: AbortSignal.timeout(9000)
      });
      const data: any = await resp.json().catch(() => ({}));
      const msgStatus = data?.messages?.[0]?.status;
      if (!resp.ok || msgStatus !== '0') {
        return {
          delivered: false,
          provider: 'vonage_sms',
          code: 'CARRIER_REJECTED',
          error: data?.messages?.[0]?.['error-text'] || `Vonage SMS falló (HTTP ${resp.status}).`
        };
      }
      return {
        delivered: true,
        provider: 'vonage_sms',
        externalId: data?.messages?.[0]?.['message-id']
      };
    } catch (err: any) {
      return {
        delivered: false,
        provider: 'vonage_sms',
        code: 'NETWORK_ERROR',
        error: `Error conectando con Vonage SMS: ${err?.message || 'timeout'}`
      };
    }
  }

  // 7. Custom HTTPS SMS Gateway Webhook
  if (status.activeSmsProvider === 'sms_webhook') {
    const webhookUrl = process.env.OTP_WEBHOOK_URL!;
    let parsed: URL;
    try {
      parsed = new URL(webhookUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error('Protocolo inválido');
      }
    } catch {
      return {
        delivered: false,
        provider: 'sms_webhook',
        code: 'SMS_PROVIDER_NOT_CONFIGURED',
        error: 'OTP_WEBHOOK_URL configurada tiene formato de URL inválido.'
      };
    }
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (process.env.OTP_WEBHOOK_TOKEN) {
        headers.Authorization = `Bearer ${process.env.OTP_WEBHOOK_TOKEN}`;
      }
      const resp = await fetch(parsed.toString(), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          app: 'NAKEIC',
          phoneNumber: e164,
          code: params.code,
          message: smsText,
          expiresInSeconds: 300
        }),
        signal: AbortSignal.timeout(9000)
      });
      if (!resp.ok) {
        return {
          delivered: false,
          provider: 'sms_webhook',
          code: 'CARRIER_REJECTED',
          error: `Pasarela SMS devolvió HTTP ${resp.status}.`
        };
      }
      return { delivered: true, provider: 'sms_webhook' };
    } catch (err: any) {
      return {
        delivered: false,
        provider: 'sms_webhook',
        code: 'NETWORK_ERROR',
        error: `Error conectando con pasarela SMS: ${err?.message || 'timeout'}`
      };
    }
  }

  // Optional automatic fallback to real email if user supplied email and email API is configured
  if (isValidEmail(params.email) && status.emailConfigured) {
    return dispatchOtpEmail(params.email!.trim(), params.code);
  }

  return {
    delivered: false,
    provider: 'unconfigured',
    code: 'SMS_PROVIDER_NOT_CONFIGURED',
    error:
      'Sin proveedor configurado. Para enviar códigos GRATIS sin pagar a terceros, usa tu propio chip Android con TextBee (TEXTBEE_API_KEY), httpSMS (HTTPSMS_API_KEY + HTTPSMS_FROM_NUMBER) o SMS Gate (SMSGATE_USERNAME + SMSGATE_PASSWORD), o envía gratis por Gmail (SMTP_USER + SMTP_PASS) en Settings → Secrets.'
  };
}

export async function verifyTwilioVerifyCode(phoneNumber: string, code: string): Promise<boolean> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID;
  const e164 = normalizePhoneToE164(phoneNumber);
  if (!sid || !authToken || !serviceSid || !e164) return false;

  try {
    const form = new URLSearchParams({
      To: e164,
      Code: String(code || '').trim()
    });
    const resp = await fetch(
      `https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/VerificationCheck`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${sid}:${authToken}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: form.toString(),
        signal: AbortSignal.timeout(9000)
      }
    );
    if (!resp.ok) return false;
    const data: any = await resp.json().catch(() => ({}));
    return data?.status === 'approved';
  } catch {
    return false;
  }
}

async function dispatchOtpEmail(toEmail: string, code: string): Promise<RealOtpDispatchResult> {
  const fromEmail = process.env.OTP_EMAIL_FROM || process.env.SMTP_USER || 'NAKEIC <no-reply@nakeic.app>';
  const cleanCode = escapeHtml(code);
  const subject = `${code} es tu código de verificación NAKEIC`;
  const text = `Tu código de verificación NAKEIC es: ${code}. Vence en 5 minutos.`;
  const html = `<div style="font-family:sans-serif;max-width:420px;margin:auto;padding:24px;background:#0f172a;color:#f8fafc;border-radius:16px">
    <h2 style="margin:0 0 8px;color:#22d3ee">NAKEIC</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#cbd5e1">Usa este código real de un solo uso para confirmar tu acceso o registro (vence en 5 minutos):</p>
    <div style="font-size:32px;font-weight:800;letter-spacing:6px;background:#1e293b;padding:16px;text-align:center;border-radius:12px;color:#ffffff">${cleanCode}</div>
  </div>`;

  // 1. FREE Gmail / Custom SMTP via Nodemailer
  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    const host = process.env.SMTP_HOST || 'smtp.gmail.com';
    const port = Number(process.env.SMTP_PORT || 465);
    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS
        },
        connectionTimeout: 9000,
        greetingTimeout: 9000,
        socketTimeout: 9000
      });
      const info = await transporter.sendMail({
        from: `NAKEIC Verificación <${process.env.SMTP_USER}>`,
        to: toEmail,
        subject,
        text,
        html
      });
      return {
        delivered: true,
        provider: 'smtp_email',
        externalId: info.messageId
      };
    } catch (err: any) {
      return {
        delivered: false,
        provider: 'smtp_email',
        code: 'CARRIER_REJECTED',
        error: `Error enviando correo SMTP: ${err?.message || 'credenciales o conexión fallida'}`
      };
    }
  }

  // 2. Brevo FREE tier (300/day without credit card)
  if (process.env.BREVO_API_KEY) {
    try {
      const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': process.env.BREVO_API_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          sender: { name: 'NAKEIC', email: process.env.OTP_EMAIL_FROM || 'no-reply@nakeic.app' },
          to: [{ email: toEmail }],
          subject,
          textContent: text,
          htmlContent: html
        }),
        signal: AbortSignal.timeout(9000)
      });
      const data: any = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return {
          delivered: false,
          provider: 'brevo_email',
          code: 'CARRIER_REJECTED',
          error: data?.message || `Brevo rechazó el correo (HTTP ${resp.status}).`
        };
      }
      return { delivered: true, provider: 'brevo_email', externalId: data?.messageId };
    } catch (err: any) {
      return {
        delivered: false,
        provider: 'brevo_email',
        code: 'NETWORK_ERROR',
        error: `Error enviando correo vía Brevo: ${err?.message || 'timeout'}`
      };
    }
  }

  // 3. Resend FREE tier (3,000/month without credit card)
  if (process.env.RESEND_API_KEY) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ from: fromEmail, to: [toEmail], subject, text, html }),
        signal: AbortSignal.timeout(9000)
      });
      const data: any = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return {
          delivered: false,
          provider: 'resend_email',
          code: 'CARRIER_REJECTED',
          error: data?.message || `Resend rechazó el correo (HTTP ${resp.status}).`
        };
      }
      return { delivered: true, provider: 'resend_email', externalId: data?.id };
    } catch (err: any) {
      return {
        delivered: false,
        provider: 'resend_email',
        code: 'NETWORK_ERROR',
        error: `Error enviando correo vía Resend: ${err?.message || 'timeout'}`
      };
    }
  }

  return {
    delivered: false,
    provider: 'unconfigured',
    code: 'SMS_PROVIDER_NOT_CONFIGURED',
    error: 'No hay proveedor de correo configurado.'
  };
}
