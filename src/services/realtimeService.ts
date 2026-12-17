/**
 * NAKEIC Real-Time WebSocket, Cloud Firestore Signaling & WebRTC Engine
 * Full-duplex real-time synchronization, messaging, and P2P WebRTC calls.
 */
import {
  auth,
  createFirestoreCallSignal,
  answerFirestoreCallSignal,
  updateFirestoreCallStatus,
  addFirestoreCallCandidate,
  subscribeFirestoreCallSignal,
  subscribeFirestoreCallCandidates
} from '../firebase';
import {
  isInsertableStreamsSupported,
  generateEphemeralCallKeyPair,
  deriveCallMediaKeyAndSas,
  attachE2eeSenderTransform,
  attachE2eeReceiverTransform
} from './e2eeService';

export type RealtimeEventHandler = (data: any) => void;

class RealtimeService {
  private ws: WebSocket | null = null;
  private currentUserId: string | null = null;
  private currentToken: string | null = null;
  private eventHandlers: Map<string, Set<RealtimeEventHandler>> = new Map();
  private reconnectTimeout: any = null;
  private reconnectAttempts: number = 0;
  private pendingQueue: Array<{ type: string; data: any }> = [];

  // WebRTC state
  private peerConnection: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private currentCallTargetUserId: string | null = null;
  private cloudCallId: string | null = null;
  private cloudCallUnsubs: Array<() => void> = [];
  private pendingCloudCandidates: RTCIceCandidateInit[] = [];
  private remoteDescSet: boolean = false;
  private queuedRemoteCandidates: RTCIceCandidateInit[] = [];
  private iceServers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ];

  // WebRTC E2EE state
  private e2eeCallPrivateKey: CryptoKey | null = null;
  private e2eeCallPublicJwkStr: string | null = null;
  private e2eeMediaAesKey: CryptoKey | null = null;
  private e2eeFrameEnabled: boolean = false;
  private e2eeSasCode: string | null = null;
  private activeCallIdForE2ee: string | null = null;
  private localInsertableSupported: boolean = false;

  constructor() {
    // initialize
  }

  private resetCallE2eeState() {
    this.e2eeCallPrivateKey = null;
    this.e2eeCallPublicJwkStr = null;
    this.e2eeMediaAesKey = null;
    this.e2eeFrameEnabled = false;
    this.e2eeSasCode = null;
    this.activeCallIdForE2ee = null;
    this.localInsertableSupported = isInsertableStreamsSupported();
  }

  public async refreshIceServers(): Promise<RTCIceServer[]> {
    try {
      const res = await fetch('/api/webrtc/config');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
          this.iceServers = data.iceServers;
        }
        this.emit('webrtc:ice_config_status', {
          turnConfigured: Boolean(data.turnConfigured),
          guidance: data.guidance
        });
      }
    } catch {
      // Keep default STUN list if endpoint unreachable
    }
    return this.iceServers;
  }

  public connect(userId: string, token?: string) {
    this.currentUserId = userId;
    if (token) {
      this.currentToken = token;
      try { localStorage.setItem('nakeic_auth_token', token); } catch (e) { /* ignore */ }
    } else {
      try {
        this.currentToken = localStorage.getItem('nakeic_auth_token') || '';
      } catch (e) {
        this.currentToken = '';
      }
    }

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      if (this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'auth:connect', data: { userId, token: this.currentToken } }));
      }
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;

    try {
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        this.reconnectAttempts = 0;
        this.ws?.send(JSON.stringify({
          type: 'auth:connect',
          data: { userId: this.currentUserId, token: this.currentToken }
        }));
        this.emit('connection:change', { isConnected: true });
      };

      this.ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          const { type, data } = payload;

          if (type === 'auth:ack') {
            while (this.pendingQueue.length > 0 && this.ws?.readyState === WebSocket.OPEN) {
              const queued = this.pendingQueue.shift();
              if (queued) {
                this.ws.send(JSON.stringify(queued));
              }
            }
          }

          this.emit(type, data);
          this.handleInternalWebRTCSignal(type, data);
        } catch (e) {
          console.error('[NAKEIC WS] Error parsing message:', e);
        }
      };

      this.ws.onclose = () => {
        this.emit('connection:change', { isConnected: false });
        clearTimeout(this.reconnectTimeout);
        const delayMs = Math.min(15000, 1500 * Math.pow(1.5, this.reconnectAttempts));
        this.reconnectAttempts++;
        this.reconnectTimeout = setTimeout(() => {
          if (this.currentUserId) {
            this.connect(this.currentUserId, this.currentToken || undefined);
          }
        }, delayMs);
      };

      this.ws.onerror = (err) => {
        console.warn('[NAKEIC WS] Connection notice:', err);
      };
    } catch (e) {
      console.error('[NAKEIC WS] Failed to initialize WebSocket:', e);
    }
  }

  public send(type: string, data: any) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, data }));
    } else if (type !== 'auth:connect') {
      this.pendingQueue.push({ type, data });
      if (this.pendingQueue.length > 100) {
        this.pendingQueue.shift();
      }
    }
  }

  public on(event: string, handler: RealtimeEventHandler) {
    if (!this.eventHandlers.has(event)) {
      this.eventHandlers.set(event, new Set());
    }
    this.eventHandlers.get(event)!.add(handler);
    return () => this.off(event, handler);
  }

  public off(event: string, handler: RealtimeEventHandler) {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      handlers.delete(handler);
    }
  }

  private emit(event: string, data: any) {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      handlers.forEach(h => h(data));
    }
  }

  public disconnect() {
    this.currentUserId = null;
    clearTimeout(this.reconnectTimeout);
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.endCall();
  }

  private createPeerConnection(targetUserId: string | null, useCloudFirestore: boolean): RTCPeerConnection {
    this.localInsertableSupported = isInsertableStreamsSupported();
    const rtcConfig: RTCConfiguration & { encodedInsertableStreams?: boolean } = {
      iceServers: this.iceServers
    };
    if (this.localInsertableSupported) {
      rtcConfig.encodedInsertableStreams = true;
    }
    this.peerConnection = new RTCPeerConnection(rtcConfig);
    this.attachPeerConnectionObservers(targetUserId, useCloudFirestore);
    return this.peerConnection;
  }

  private addLocalStreamWithE2ee(stream: MediaStream) {
    if (!this.peerConnection) return;
    stream.getTracks().forEach(track => {
      const sender = this.peerConnection?.addTrack(track, stream);
      if (sender && this.localInsertableSupported) {
        attachE2eeSenderTransform(sender, () => ({
          enabled: this.e2eeFrameEnabled,
          key: this.e2eeMediaAesKey
        }));
      }
    });
  }

  private attachPeerConnectionObservers(targetUserId: string | null, useCloudFirestore: boolean) {
    if (!this.peerConnection) return;

    this.peerConnection.onicecandidate = (event) => {
      if (!event.candidate) return;
      if (useCloudFirestore) {
        const candJson = event.candidate.toJSON();
        if (this.cloudCallId) {
          addFirestoreCallCandidate(this.cloudCallId, candJson).catch(() => {});
        } else {
          this.pendingCloudCandidates.push(candJson);
        }
      } else if (targetUserId) {
        this.send('webrtc:ice_candidate', {
          targetUserId,
          candidate: event.candidate
        });
      }
    };

    this.peerConnection.oniceconnectionstatechange = () => {
      const state = this.peerConnection?.iceConnectionState || 'new';
      this.emit('webrtc:ice_state', { state });
      if (state === 'failed') {
        this.emit('webrtc:call_error', {
          message: 'No se pudo establecer la ruta de audio/video WebRTC (verifique servidor TURN en redes con NAT simétrico).'
        });
      }
    };

    this.remoteStream = new MediaStream();
    this.peerConnection.ontrack = (event) => {
      if (event.receiver && this.localInsertableSupported) {
        attachE2eeReceiverTransform(event.receiver, () => ({
          enabled: this.e2eeFrameEnabled,
          key: this.e2eeMediaAesKey
        }));
      }
      const incoming = event.streams?.[0];
      if (incoming) {
        incoming.getTracks().forEach(track => this.remoteStream?.addTrack(track));
      } else if (event.track) {
        this.remoteStream?.addTrack(event.track);
      }
      this.emit('webrtc:remote_stream', { stream: this.remoteStream });
    };
  }

  private async flushQueuedRemoteCandidates() {
    if (!this.peerConnection || !this.remoteDescSet) return;
    while (this.queuedRemoteCandidates.length > 0) {
      const cand = this.queuedRemoteCandidates.shift();
      if (cand) {
        try {
          await this.peerConnection.addIceCandidate(new RTCIceCandidate(cand));
        } catch {
          // ignore late/duplicate candidate
        }
      }
    }
  }

  // --- Cross-Device Cloud Firestore WebRTC Calls (PC <-> Mobile across any server) ---

  public async startFirestoreCall(params: {
    calleeUid: string;
    callerName: string;
    callerAvatar?: string;
    calleeName?: string;
    isVideo: boolean;
  }): Promise<{ stream: MediaStream; callId: string }> {
    const myUid = auth.currentUser?.uid;
    if (!myUid) {
      throw new Error('Debes iniciar sesión con Google para llamar entre dispositivos.');
    }

    this.resetCallE2eeState();
    await this.refreshIceServers();
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Este navegador o dispositivo no soporta captura WebRTC de micrófono/cámara.');
    }

    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: params.isVideo ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } : false
      });
    } catch {
      throw new Error(
        params.isVideo
          ? 'Permiso de cámara o micrófono denegado/no disponible para videollamada.'
          : 'Permiso de micrófono denegado o no disponible para llamada de voz.'
      );
    }

    const eph = await generateEphemeralCallKeyPair();
    this.e2eeCallPrivateKey = eph.privateKey;
    this.e2eeCallPublicJwkStr = eph.publicJwkStr;

    this.remoteDescSet = false;
    this.queuedRemoteCandidates = [];
    this.pendingCloudCandidates = [];
    this.createPeerConnection(null, true);
    this.addLocalStreamWithE2ee(this.localStream);

    const offer = await this.peerConnection!.createOffer();
    await this.peerConnection!.setLocalDescription(offer);

    const callId = await createFirestoreCallSignal({
      calleeUid: params.calleeUid,
      callerName: params.callerName,
      callerAvatar: params.callerAvatar,
      calleeName: params.calleeName,
      isVideo: params.isVideo,
      offerSdp: { type: offer.type, sdp: offer.sdp },
      callerE2eePubKey: eph.publicJwkStr,
      callerFrameE2ee: this.localInsertableSupported
    });
    this.cloudCallId = callId;
    this.activeCallIdForE2ee = callId;

    // Flush any ICE candidates generated before callId was persisted
    while (this.pendingCloudCandidates.length > 0) {
      const cand = this.pendingCloudCandidates.shift();
      if (cand) addFirestoreCallCandidate(callId, cand).catch(() => {});
    }

    const unsubSignal = subscribeFirestoreCallSignal(callId, async signal => {
      if (signal.status === 'answered' && signal.answerSdp && this.peerConnection && !this.remoteDescSet) {
        try {
          if (signal.calleeE2eePubKey && this.e2eeCallPrivateKey && this.e2eeCallPublicJwkStr) {
            try {
              const derived = await deriveCallMediaKeyAndSas({
                localPrivateKey: this.e2eeCallPrivateKey,
                localPublicJwkStr: this.e2eeCallPublicJwkStr,
                peerPublicJwkStr: signal.calleeE2eePubKey,
                callId
              });
              this.e2eeMediaAesKey = derived.mediaAesKey;
              this.e2eeSasCode = derived.sasCode;
              this.e2eeFrameEnabled = Boolean(this.localInsertableSupported && signal.calleeFrameE2ee);
              this.emit('webrtc:e2ee_ready', {
                callId,
                sasCode: derived.sasCode,
                frameMode: this.e2eeFrameEnabled ? 'aes-gcm-frames' : 'dtls-srtp'
              });
            } catch (e2eeErr) {
              console.warn('[NAKEIC E2EE] Call key derivation notice:', e2eeErr);
            }
          }
          await this.peerConnection.setRemoteDescription(new RTCSessionDescription(signal.answerSdp));
          this.remoteDescSet = true;
          await this.flushQueuedRemoteCandidates();
          this.emit('webrtc:call_accepted', { callId });
        } catch (err) {
          console.error('[NAKEIC Cloud WebRTC] Error setting remote answer:', err);
        }
      } else if (signal.status === 'rejected' || signal.status === 'ended') {
        this.endCall(true);
      }
    });

    const unsubCandidates = subscribeFirestoreCallCandidates(callId, myUid, async cand => {
      if (this.peerConnection && this.remoteDescSet) {
        try {
          await this.peerConnection.addIceCandidate(new RTCIceCandidate(cand));
        } catch {
          // ignore
        }
      } else {
        this.queuedRemoteCandidates.push(cand);
      }
    });

    this.cloudCallUnsubs.push(unsubSignal, unsubCandidates);
    return { stream: this.localStream, callId };
  }

  public async acceptFirestoreIncomingCall(params: {
    callId: string;
    offerSdp: RTCSessionDescriptionInit;
    isVideo: boolean;
    callerE2eePubKey?: string;
    callerFrameE2ee?: boolean;
  }): Promise<MediaStream> {
    const myUid = auth.currentUser?.uid;
    if (!myUid) {
      throw new Error('Debes iniciar sesión con Google para contestar la llamada.');
    }

    this.resetCallE2eeState();
    this.cloudCallId = params.callId;
    this.activeCallIdForE2ee = params.callId;
    await this.refreshIceServers();
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Este dispositivo no soporta captura WebRTC.');
    }

    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: params.isVideo ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } : false
      });
    } catch {
      this.cloudCallId = null;
      throw new Error('Debes autorizar el micrófono/cámara para contestar la llamada.');
    }

    const eph = await generateEphemeralCallKeyPair();
    this.e2eeCallPrivateKey = eph.privateKey;
    this.e2eeCallPublicJwkStr = eph.publicJwkStr;

    if (params.callerE2eePubKey) {
      try {
        const derived = await deriveCallMediaKeyAndSas({
          localPrivateKey: eph.privateKey,
          localPublicJwkStr: eph.publicJwkStr,
          peerPublicJwkStr: params.callerE2eePubKey,
          callId: params.callId
        });
        this.e2eeMediaAesKey = derived.mediaAesKey;
        this.e2eeSasCode = derived.sasCode;
        this.e2eeFrameEnabled = Boolean(this.localInsertableSupported && params.callerFrameE2ee);
        this.emit('webrtc:e2ee_ready', {
          callId: params.callId,
          sasCode: derived.sasCode,
          frameMode: this.e2eeFrameEnabled ? 'aes-gcm-frames' : 'dtls-srtp'
        });
      } catch (e2eeErr) {
        console.warn('[NAKEIC E2EE] Callee key derivation notice:', e2eeErr);
      }
    }

    this.remoteDescSet = false;
    this.queuedRemoteCandidates = [];
    this.pendingCloudCandidates = [];
    this.createPeerConnection(null, true);
    this.addLocalStreamWithE2ee(this.localStream);

    await this.peerConnection!.setRemoteDescription(new RTCSessionDescription(params.offerSdp));
    this.remoteDescSet = true;
    await this.flushQueuedRemoteCandidates();

    const answer = await this.peerConnection!.createAnswer();
    await this.peerConnection!.setLocalDescription(answer);
    await answerFirestoreCallSignal(
      params.callId,
      { type: answer.type, sdp: answer.sdp },
      eph.publicJwkStr,
      this.localInsertableSupported
    );

    while (this.pendingCloudCandidates.length > 0) {
      const cand = this.pendingCloudCandidates.shift();
      if (cand) addFirestoreCallCandidate(params.callId, cand).catch(() => {});
    }

    const unsubSignal = subscribeFirestoreCallSignal(params.callId, signal => {
      if (signal.status === 'rejected' || signal.status === 'ended') {
        this.endCall(true);
      }
    });

    const unsubCandidates = subscribeFirestoreCallCandidates(params.callId, myUid, async cand => {
      if (this.peerConnection && this.remoteDescSet) {
        try {
          await this.peerConnection.addIceCandidate(new RTCIceCandidate(cand));
        } catch {
          // ignore
        }
      } else {
        this.queuedRemoteCandidates.push(cand);
      }
    });

    this.cloudCallUnsubs.push(unsubSignal, unsubCandidates);
    return this.localStream;
  }

  // --- Local WebSocket WebRTC Implementation ---

  public async startCall(targetUserId: string, caller: { id: string; displayName: string; avatarUrl: string }, isVideo: boolean): Promise<MediaStream> {
    this.resetCallE2eeState();
    this.currentCallTargetUserId = targetUserId;
    await this.refreshIceServers();

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Este navegador o dispositivo no soporta captura WebRTC de micrófono/cámara.');
    }

    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: isVideo ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } : false
      });
    } catch {
      this.currentCallTargetUserId = null;
      throw new Error(
        isVideo
          ? 'Permiso de cámara o micrófono denegado/no disponible para videollamada.'
          : 'Permiso de micrófono denegado o no disponible para llamada de voz.'
      );
    }

    const callId = `ws_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.activeCallIdForE2ee = callId;
    const eph = await generateEphemeralCallKeyPair();
    this.e2eeCallPrivateKey = eph.privateKey;
    this.e2eeCallPublicJwkStr = eph.publicJwkStr;

    this.remoteDescSet = false;
    this.queuedRemoteCandidates = [];
    this.createPeerConnection(targetUserId, false);
    this.addLocalStreamWithE2ee(this.localStream);

    const offer = await this.peerConnection!.createOffer();
    await this.peerConnection!.setLocalDescription(offer);

    this.send('webrtc:call_user', {
      callId,
      callerId: caller.id,
      callerName: caller.displayName,
      callerAvatar: caller.avatarUrl,
      targetUserId,
      isVideo,
      offerSdp: offer,
      callerE2eePubKey: eph.publicJwkStr,
      callerFrameE2ee: this.localInsertableSupported
    });

    return this.localStream;
  }

  public async acceptIncomingCall(callData: {
    callId?: string;
    callerId: string;
    offerSdp: any;
    isVideo: boolean;
    callerE2eePubKey?: string;
    callerFrameE2ee?: boolean;
  }): Promise<MediaStream> {
    this.resetCallE2eeState();
    this.currentCallTargetUserId = callData.callerId;
    await this.refreshIceServers();

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Este dispositivo no soporta captura WebRTC.');
    }

    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callData.isVideo ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } : false
      });
    } catch {
      this.currentCallTargetUserId = null;
      throw new Error('Debes autorizar el micrófono/cámara para contestar la llamada.');
    }

    const callId = callData.callId || `ws_${callData.callerId}`;
    this.activeCallIdForE2ee = callId;
    const eph = await generateEphemeralCallKeyPair();
    this.e2eeCallPrivateKey = eph.privateKey;
    this.e2eeCallPublicJwkStr = eph.publicJwkStr;

    if (callData.callerE2eePubKey) {
      try {
        const derived = await deriveCallMediaKeyAndSas({
          localPrivateKey: eph.privateKey,
          localPublicJwkStr: eph.publicJwkStr,
          peerPublicJwkStr: callData.callerE2eePubKey,
          callId
        });
        this.e2eeMediaAesKey = derived.mediaAesKey;
        this.e2eeSasCode = derived.sasCode;
        this.e2eeFrameEnabled = Boolean(this.localInsertableSupported && callData.callerFrameE2ee);
        this.emit('webrtc:e2ee_ready', {
          callId,
          sasCode: derived.sasCode,
          frameMode: this.e2eeFrameEnabled ? 'aes-gcm-frames' : 'dtls-srtp'
        });
      } catch (e2eeErr) {
        console.warn('[NAKEIC E2EE] WS callee derivation notice:', e2eeErr);
      }
    }

    this.remoteDescSet = false;
    this.queuedRemoteCandidates = [];
    this.createPeerConnection(callData.callerId, false);
    this.addLocalStreamWithE2ee(this.localStream);

    if (callData.offerSdp) {
      await this.peerConnection!.setRemoteDescription(new RTCSessionDescription(callData.offerSdp));
      this.remoteDescSet = true;
      await this.flushQueuedRemoteCandidates();
      const answer = await this.peerConnection!.createAnswer();
      await this.peerConnection!.setLocalDescription(answer);

      this.send('webrtc:call_accept', {
        callId,
        callerId: callData.callerId,
        targetUserId: this.currentUserId,
        answerSdp: answer,
        calleeE2eePubKey: eph.publicJwkStr,
        calleeFrameE2ee: this.localInsertableSupported
      });
    }

    return this.localStream;
  }

  public rejectCall(callerId: string, cloudCallId?: string) {
    if (cloudCallId) {
      updateFirestoreCallStatus(cloudCallId, 'rejected').catch(() => {});
    } else if (callerId) {
      this.send('webrtc:call_reject', {
        callerId,
        targetUserId: this.currentUserId
      });
    }
    this.endCall(true);
  }

  public endCall(skipRemoteNotify = false) {
    if (!skipRemoteNotify) {
      if (this.cloudCallId) {
        updateFirestoreCallStatus(this.cloudCallId, 'ended').catch(() => {});
      } else if (this.currentCallTargetUserId) {
        this.send('webrtc:call_end', {
          recipientId: this.currentCallTargetUserId,
          endedBy: this.currentUserId
        });
      }
    }

    while (this.cloudCallUnsubs.length > 0) {
      const unsub = this.cloudCallUnsubs.pop();
      try { unsub?.(); } catch {}
    }
    this.cloudCallId = null;
    this.pendingCloudCandidates = [];
    this.remoteDescSet = false;
    this.queuedRemoteCandidates = [];
    this.resetCallE2eeState();

    if (this.localStream) {
      this.localStream.getTracks().forEach(t => t.stop());
      this.localStream = null;
    }

    if (this.peerConnection) {
      this.peerConnection.close();
      this.peerConnection = null;
    }

    this.remoteStream = null;
    this.currentCallTargetUserId = null;
    this.emit('webrtc:call_ended', {});
  }

  private async handleInternalWebRTCSignal(type: string, data: any) {
    if (type === 'webrtc:call_accepted' && this.peerConnection && data.answerSdp) {
      const effectiveCallId = data.callId || this.activeCallIdForE2ee || '';
      if (data.calleeE2eePubKey && this.e2eeCallPrivateKey && this.e2eeCallPublicJwkStr) {
        try {
          const derived = await deriveCallMediaKeyAndSas({
            localPrivateKey: this.e2eeCallPrivateKey,
            localPublicJwkStr: this.e2eeCallPublicJwkStr,
            peerPublicJwkStr: data.calleeE2eePubKey,
            callId: effectiveCallId
          });
          this.e2eeMediaAesKey = derived.mediaAesKey;
          this.e2eeSasCode = derived.sasCode;
          this.e2eeFrameEnabled = Boolean(this.localInsertableSupported && data.calleeFrameE2ee);
          this.emit('webrtc:e2ee_ready', {
            callId: effectiveCallId,
            sasCode: derived.sasCode,
            frameMode: this.e2eeFrameEnabled ? 'aes-gcm-frames' : 'dtls-srtp'
          });
        } catch (e2eeErr) {
          console.warn('[NAKEIC E2EE] WS caller derivation notice:', e2eeErr);
        }
      }
      await this.peerConnection.setRemoteDescription(new RTCSessionDescription(data.answerSdp));
      this.remoteDescSet = true;
      await this.flushQueuedRemoteCandidates();
    } else if (type === 'webrtc:ice_candidate' && this.peerConnection && data.candidate) {
      try {
        if (this.remoteDescSet) {
          await this.peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate));
        } else {
          this.queuedRemoteCandidates.push(data.candidate);
        }
      } catch (e) {
        console.error('[NAKEIC WebRTC] Error adding ICE candidate:', e);
      }
    } else if (type === 'webrtc:call_ended') {
      this.endCall(true);
    }
  }

  public getLocalStream(): MediaStream | null {
    return this.localStream;
  }

  public getRemoteStream(): MediaStream | null {
    return this.remoteStream;
  }

  public getCallE2eeStatus(): { enabled: boolean; sasCode: string | null; frameEncrypted: boolean } {
    return {
      enabled: Boolean(this.e2eeMediaAesKey),
      sasCode: this.e2eeSasCode,
      frameEncrypted: this.e2eeFrameEnabled
    };
  }
}

export const realtime = new RealtimeService();
