import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Disc,
  Mic,
  MicOff,
  PhoneOff,
  ShieldAlert,
  Square,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../services/api';
import type { ActiveCallSession, User } from '../types';
import { SafeImage } from './SafeImage';

interface CallOverlayProps {
  call: ActiveCallSession;
  currentUser: User;
  wsRef: React.MutableRefObject<WebSocket | null>;
  incomingWsEvent: { event: string; payload: any } | null;
  onCloseCall: () => void;
  onRecordingSaved: () => void;
}

interface RemotePeer {
  userId: string;
  displayName: string;
  avatarUrl: string;
  stream?: MediaStream;
}

export function CallOverlay({
  call,
  currentUser,
  wsRef,
  incomingWsEvent,
  onCloseCall,
  onRecordingSaved,
}: CallOverlayProps) {
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(call.callType === 'video');
  const [mediaError, setMediaError] = useState('');
  const [participants, setParticipants] = useState<RemotePeer[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);

  // Recording with mandatory consent state
  const [recordingActive, setRecordingActive] = useState(false);
  const [authorizedByNames, setAuthorizedByNames] = useState<string[]>([]);
  const [consentPrompt, setConsentPrompt] = useState<{
    requestedByName: string;
  } | null>(null);
  const [recordingNotice, setRecordingNotice] = useState('');
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingStartRef = useRef<number>(0);

  const sendWs = (event: string, payload: any) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ event, payload }));
    }
  };

  const acquireLocalMedia = async () => {
    setMediaError('');
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMediaError(
        'Este navegador ou WebView não expõe acesso direto à câmera/microfone aqui. Verifique se está em HTTPS ou conceda permissão ao app.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: call.callType === 'video',
      });
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      setCamOn(call.callType === 'video');
    } catch {
      try {
        const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        localStreamRef.current?.getTracks().forEach((t) => t.stop());
        localStreamRef.current = audioOnly;
        setCamOn(false);
        setMediaError('Câmera indisponível ou negada; conectado com áudio.');
      } catch {
        setMediaError(
          'Precisamos da sua permissão de microfone (e câmera, em chamadas de vídeo) para transmitir sua voz e imagem. Libere o acesso no navegador/aparelho e clique em tentar novamente.'
        );
      }
    }
  };

  // Acquire local media & join WebRTC room
  useEffect(() => {
    let mounted = true;
    (async () => {
      await acquireLocalMedia();
      if (!mounted) {
        localStreamRef.current?.getTracks().forEach((t) => t.stop());
        return;
      }
      sendWs('call:join', { callId: call.callId });
    })();

    return () => {
      mounted = false;
      sendWs('call:leave', { callId: call.callId });
      peersRef.current.forEach((pc) => pc.close());
      peersRef.current.clear();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    };
  }, [call.callId]);

  // Recording elapsed clock
  useEffect(() => {
    if (!recordingActive) {
      setRecordingSeconds(0);
      return;
    }
    const timer = setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [recordingActive]);

  const createPeerConnection = (targetUserId: string, displayName: string, avatarUrl: string) => {
    if (peersRef.current.has(targetUserId)) {
      return peersRef.current.get(targetUserId)!;
    }
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });

    localStreamRef.current?.getTracks().forEach((track) => {
      pc.addTrack(track, localStreamRef.current!);
    });

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        sendWs('call:ice', { callId: call.callId, targetUserId, data: e.candidate });
      }
    };

    pc.ontrack = (e) => {
      const [remoteStream] = e.streams;
      setParticipants((prev) =>
        prev.map((p) => (p.userId === targetUserId ? { ...p, stream: remoteStream } : p))
      );
    };

    peersRef.current.set(targetUserId, pc);
    setParticipants((prev) =>
      prev.some((p) => p.userId === targetUserId)
        ? prev
        : [...prev, { userId: targetUserId, displayName, avatarUrl }]
    );
    return pc;
  };

  // Handle WebSocket signaling & recording consent events
  useEffect(() => {
    if (!incomingWsEvent) return;
    const { event, payload } = incomingWsEvent;
    if (payload?.callId && payload.callId !== call.callId) return;

    (async () => {
      switch (event) {
        case 'call:room_state': {
          const others = (payload.participants || []).filter(
            (p: any) => p.userId !== currentUser.id
          );
          setParticipants(others);
          for (const p of others) {
            const pc = createPeerConnection(p.userId, p.displayName, p.avatarUrl);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendWs('call:offer', { callId: call.callId, targetUserId: p.userId, data: offer });
          }
          if (payload.recordingActive) {
            setRecordingActive(true);
            setAuthorizedByNames(payload.authorizedByNames || []);
          }
          break;
        }

        case 'call:participant_joined': {
          const p = payload.participant;
          if (p && p.userId !== currentUser.id) {
            createPeerConnection(p.userId, p.displayName, p.avatarUrl);
          }
          break;
        }

        case 'call:participant_left': {
          const uid = payload.userId;
          peersRef.current.get(uid)?.close();
          peersRef.current.delete(uid);
          setParticipants((prev) => prev.filter((p) => p.userId !== uid));
          break;
        }

        case 'call:offer': {
          const pc = createPeerConnection(payload.fromUserId, 'Participante', '');
          await pc.setRemoteDescription(new RTCSessionDescription(payload.data));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendWs('call:answer', {
            callId: call.callId,
            targetUserId: payload.fromUserId,
            data: answer,
          });
          break;
        }

        case 'call:answer': {
          const pc = peersRef.current.get(payload.fromUserId);
          if (pc) {
            await pc.setRemoteDescription(new RTCSessionDescription(payload.data));
          }
          break;
        }

        case 'call:ice': {
          const pc = peersRef.current.get(payload.fromUserId);
          if (pc && payload.data) {
            await pc.addIceCandidate(new RTCIceCandidate(payload.data)).catch(() => {});
          }
          break;
        }

        case 'call:recording_consent_prompt': {
          if (payload.requestedByUserId !== currentUser.id) {
            setConsentPrompt({ requestedByName: payload.requestedByName });
          } else {
            setRecordingNotice('Aguardando consentimento explícito de todos os participantes...');
          }
          break;
        }

        case 'call:recording_rejected': {
          setConsentPrompt(null);
          setRecordingActive(false);
          setRecordingNotice(payload.reason || 'Gravação não autorizada por todos.');
          break;
        }

        case 'call:recording_started': {
          setConsentPrompt(null);
          setAuthorizedByNames(payload.authorizedByNames || [currentUser.displayName]);
          setRecordingNotice('');
          startMediaRecorder(payload.authorizedByNames || [currentUser.displayName]);
          break;
        }

        case 'call:recording_stopped': {
          stopMediaRecorder();
          setRecordingNotice(`Gravação encerrada por ${payload.stoppedByName}.`);
          break;
        }
      }
    })();
  }, [incomingWsEvent]);

  const startMediaRecorder = (authNames: string[]) => {
    const stream = localStreamRef.current;
    if (!stream || typeof MediaRecorder === 'undefined') {
      setRecordingActive(true);
      return;
    }
    try {
      recordedChunksRef.current = [];
      const mimeType =
        call.callType === 'audio'
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
            ? 'video/webm;codecs=vp8,opus'
            : 'video/webm';
      const rec = new MediaRecorder(stream, { mimeType });
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };
      rec.onstop = async () => {
        const blob = new Blob(recordedChunksRef.current, { type: mimeType });
        if (blob.size === 0) return;
        const durationSec = Math.max(1, Math.round((Date.now() - recordingStartRef.current) / 1000));
        const fd = new FormData();
        fd.append('file', blob, `gravacao_${call.roomCode}.webm`);
        fd.append('callId', call.callId);
        if (call.channelId) fd.append('channelId', call.channelId);
        fd.append('title', `Chamada ${call.channelName || 'ConectaFé'} (${call.roomCode})`);
        fd.append('mediaType', call.callType);
        fd.append('durationSec', String(durationSec));
        fd.append('authorizedBy', JSON.stringify(authNames));
        fd.append(
          'participantIds',
          JSON.stringify([currentUser.id, ...participants.map((p) => p.userId)])
        );

        const token = getAuthToken();
        await fetch('/api/recordings', {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: fd,
          credentials: 'include',
        });
        setRecordingNotice('Gravação salva em segurança na aba GRAVADOS (Privado) do seu perfil.');
        onRecordingSaved();
      };
      recordingStartRef.current = Date.now();
      rec.start(1000);
      recorderRef.current = rec;
      setRecordingActive(true);
    } catch {
      setRecordingNotice('Não foi possível iniciar o gravador de mídia neste navegador.');
    }
  };

  const stopMediaRecorder = () => {
    setRecordingActive(false);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const toggleMic = () => {
    const next = !micOn;
    localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = next));
    setMicOn(next);
  };

  const toggleCam = () => {
    const next = !camOn;
    localStreamRef.current?.getVideoTracks().forEach((t) => (t.enabled = next));
    setCamOn(next);
  };

  const handleEndCall = async () => {
    if (recordingActive) {
      sendWs('call:recording_stop', { callId: call.callId });
      stopMediaRecorder();
    }
    if (call.isHost) {
      await apiFetch(`/api/calls/${call.callId}/end`, { method: 'POST' }).catch(() => {});
    }
    onCloseCall();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#04060c]/95 backdrop-blur-xl flex flex-col justify-between p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Chamada em tempo real"
    >
      {/* Top Bar */}
      <div className="max-w-6xl w-full mx-auto flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-blue-400">
            {call.channelName ? `Canal: ${call.channelName}` : 'Chamada Privada'} ·{' '}
            {call.callType === 'video' ? 'Vídeo' : 'Áudio'}
          </div>
          <h2 className="font-display text-lg font-bold text-white">
            Sala {call.roomCode}
          </h2>
        </div>

        <div className="flex items-center gap-3">
          {recordingActive && (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-red-950/80 border border-red-600/60 text-xs font-semibold text-red-200">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
              <span className="tabular-nums">
                Gravando ({Math.floor(recordingSeconds / 60)}:
                {String(recordingSeconds % 60).padStart(2, '0')}) · Autorizado por:{' '}
                {authorizedByNames.join(', ')}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(
                `${window.location.origin}/?callCode=${call.roomCode}`
              );
              setCopiedCode(true);
              setTimeout(() => setCopiedCode(false), 2500);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-white"
          >
            {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedCode ? 'Link copiado!' : `Convite: ${call.roomCode}`}</span>
          </button>
        </div>
      </div>

      {/* Notices */}
      {(mediaError || recordingNotice) && (
        <div className="max-w-4xl w-full mx-auto space-y-2">
          {mediaError && (
            <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-700/50 text-xs text-amber-200 flex flex-col sm:flex-row items-center justify-between gap-3">
              <span className="text-center sm:text-left">{mediaError}</span>
              <button
                type="button"
                onClick={acquireLocalMedia}
                className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 font-semibold shrink-0"
              >
                Tentar permissão novamente
              </button>
            </div>
          )}
          {recordingNotice && (
            <div className="p-3 rounded-xl bg-blue-950/50 border border-blue-700/50 text-xs text-blue-200 text-center">
              {recordingNotice}
            </div>
          )}
        </div>
      )}

      {/* Video / Audio Grid */}
      <div className="max-w-6xl w-full mx-auto flex-1 my-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-center">
        {/* Local tile */}
        <div className="relative aspect-video rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 flex items-center justify-center">
          {call.callType === 'video' && camOn ? (
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="flex flex-col items-center gap-3">
              <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-blue-500">
                <SafeImage
                  src={currentUser.avatarUrl}
                  alt={currentUser.displayName}
                  className="w-full h-full object-cover"
                />
              </div>
              <span className="text-sm font-semibold text-white">{currentUser.displayName} (Você)</span>
            </div>
          )}
          <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-black/70 text-xs text-white">
            Você {!micOn && '· Mudo'}
          </div>
        </div>

        {/* Remote participants */}
        {participants.map((p) => (
          <RemoteTile key={p.userId} peer={p} callType={call.callType} />
        ))}
      </div>

      {/* Bottom Controls */}
      <div className="max-w-3xl w-full mx-auto flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={toggleMic}
          className={`inline-flex items-center gap-2 px-4 py-3 rounded-2xl text-xs font-semibold border transition-colors ${
            micOn
              ? 'bg-slate-900 border-slate-700 text-white hover:bg-slate-800'
              : 'bg-red-950/70 border-red-700 text-red-200'
          }`}
        >
          {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          <span>{micOn ? 'Microfone ativo' : 'Microfone mudo'}</span>
        </button>

        {call.callType === 'video' && (
          <button
            type="button"
            onClick={toggleCam}
            className={`inline-flex items-center gap-2 px-4 py-3 rounded-2xl text-xs font-semibold border transition-colors ${
              camOn
                ? 'bg-slate-900 border-slate-700 text-white hover:bg-slate-800'
                : 'bg-red-950/70 border-red-700 text-red-200'
            }`}
          >
            {camOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
            <span>{camOn ? 'Câmera ativa' : 'Câmera desligada'}</span>
          </button>
        )}

        {/* Recording button ONLY inside channel calls */}
        {call.channelId && (
          <button
            type="button"
            onClick={() => {
              if (recordingActive) {
                sendWs('call:recording_stop', { callId: call.callId });
                stopMediaRecorder();
              } else {
                sendWs('call:recording_request', { callId: call.callId });
              }
            }}
            className={`inline-flex items-center gap-2 px-4 py-3 rounded-2xl text-xs font-semibold border transition-colors ${
              recordingActive
                ? 'bg-red-600 border-red-500 text-white'
                : 'bg-slate-900 border-slate-700 text-amber-300 hover:bg-slate-800'
            }`}
          >
            {recordingActive ? <Square className="w-4 h-4" /> : <Disc className="w-4 h-4" />}
            <span>{recordingActive ? 'Parar gravação' : 'Gravar chamada (com consentimento)'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleEndCall}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-red-600 hover:bg-red-500 text-xs font-semibold text-white"
        >
          <PhoneOff className="w-4 h-4" />
          <span>Encerrar chamada</span>
        </button>
      </div>

      {/* Consent Prompt Modal */}
      {consentPrompt && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Solicitação de consentimento para gravação"
        >
          <div className="cf-surface-elevated rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-3 text-amber-300">
              <ShieldAlert className="w-6 h-6 shrink-0" />
              <h3 className="font-display text-lg font-bold text-white">
                Autorizar gravação da chamada?
              </h3>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              <strong>{consentPrompt.requestedByName}</strong> solicitou gravar esta chamada do canal.
              A gravação só será iniciada se <strong>todos os participantes</strong> concordarem explicitamente e ficará salva de forma privada inicialmente.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  sendWs('call:recording_consent', { callId: call.callId, consent: false });
                  setConsentPrompt(null);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
              >
                <X className="w-3.5 h-3.5" /> Não autorizo
              </button>
              <button
                type="button"
                onClick={() => {
                  sendWs('call:recording_consent', { callId: call.callId, consent: true });
                  setConsentPrompt(null);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
              >
                <Check className="w-3.5 h-3.5" /> Autorizar gravação
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function RemoteTile({ peer, callType }: { peer: RemotePeer; callType: 'audio' | 'video' }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (videoRef.current && peer.stream) {
      videoRef.current.srcObject = peer.stream;
    }
  }, [peer.stream]);

  return (
    <div className="relative aspect-video rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 flex items-center justify-center">
      {peer.stream && callType === 'video' ? (
        <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
      ) : (
        <div className="flex flex-col items-center gap-3">
          {peer.stream && <audio ref={videoRef as any} autoPlay />}
          <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-slate-700">
            <SafeImage
              src={peer.avatarUrl}
              alt={peer.displayName}
              fallbackLabel={peer.displayName}
              className="w-full h-full object-cover"
            />
          </div>
          <span className="text-sm font-semibold text-white">{peer.displayName}</span>
        </div>
      )}
      <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-black/70 text-xs text-white">
        {peer.displayName}
      </div>
    </div>
  );
}
