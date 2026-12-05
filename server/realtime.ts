import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { db } from './db';

interface AuthenticatedSocket extends WebSocket {
  userId?: string;
  displayName?: string;
  isAlive?: boolean;
}

interface CallRoomState {
  callId: string;
  channelId: string | null;
  participants: Map<string, { userId: string; displayName: string; avatarUrl: string }>;
  recordingState: {
    active: boolean;
    requestedByUserId: string | null;
    requestedByName: string | null;
    consents: Map<string, boolean>;
    authorizedByNames: string[];
  };
}

export interface RealtimeHooks {
  onVideoCallJoined?: (userId: string) => void;
}

const userSockets = new Map<string, Set<AuthenticatedSocket>>();
const callRooms = new Map<string, CallRoomState>();

export function sendToUser(userId: string, event: string, payload: unknown): void {
  const sockets = userSockets.get(userId);
  if (!sockets) return;
  const serialized = JSON.stringify({ event, payload });
  for (const sock of sockets) {
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(serialized);
    }
  }
}

export function broadcastToRoom(
  callId: string,
  event: string,
  payload: unknown,
  exceptUserId?: string
): void {
  const room = callRooms.get(callId);
  if (!room) return;
  for (const participantId of room.participants.keys()) {
    if (exceptUserId && participantId === exceptUserId) continue;
    sendToUser(participantId, event, payload);
  }
}

export function getOnlineUserIds(): string[] {
  return Array.from(userSockets.keys());
}

export function initRealtimeServer(httpServer: HttpServer, hooks?: RealtimeHooks): void {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      const sock = client as AuthenticatedSocket;
      if (sock.isAlive === false) {
        sock.terminate();
        continue;
      }
      sock.isAlive = false;
      sock.ping();
    }
  }, 30000);

  wss.on('close', () => clearInterval(heartbeat));

  wss.on('connection', (ws: AuthenticatedSocket, req) => {
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    const url = new URL(req.url || '/ws', 'http://localhost');
    const token = url.searchParams.get('token');

    if (token) {
      authenticateSocket(ws, token);
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { event?: string; payload?: any };
        if (!msg.event) return;

        if (msg.event === 'auth' && typeof msg.payload?.token === 'string') {
          authenticateSocket(ws, msg.payload.token);
          return;
        }

        if (!ws.userId) return;
        const userId = ws.userId;

        switch (msg.event) {
          case 'call:join': {
            const { callId } = msg.payload || {};
            if (!callId) return;
            const callRow = db
              .prepare('SELECT id, channelId, callType, status FROM calls WHERE id = ?')
              .get(callId) as
              | { id: string; channelId: string | null; callType: string; status: string }
              | undefined;
            if (!callRow || callRow.status !== 'active') return;

            const userRow = db
              .prepare('SELECT id AS userId, displayName, avatarUrl FROM users WHERE id = ?')
              .get(userId) as { userId: string; displayName: string; avatarUrl: string } | undefined;
            if (!userRow) return;

            db.prepare(`
              INSERT INTO call_participants (callId, userId, status, joinedAt)
              VALUES (?, ?, 'joined', ?)
              ON CONFLICT(callId, userId) DO UPDATE SET status = 'joined', joinedAt = excluded.joinedAt
            `).run(callId, userId, new Date().toISOString());

            if (callRow.callType === 'video') {
              hooks?.onVideoCallJoined?.(userId);
            }

            let room = callRooms.get(callId);
            if (!room) {
              room = {
                callId,
                channelId: callRow.channelId,
                participants: new Map(),
                recordingState: {
                  active: false,
                  requestedByUserId: null,
                  requestedByName: null,
                  consents: new Map(),
                  authorizedByNames: [],
                },
              };
              callRooms.set(callId, room);
            }

            room.participants.set(userId, userRow);

            sendToUser(userId, 'call:room_state', {
              callId,
              participants: Array.from(room.participants.values()),
              recordingActive: room.recordingState.active,
              authorizedByNames: room.recordingState.authorizedByNames,
            });

            broadcastToRoom(
              callId,
              'call:participant_joined',
              { callId, participant: userRow },
              userId
            );
            break;
          }

          case 'call:leave': {
            const { callId } = msg.payload || {};
            if (!callId) return;
            removeParticipantFromRoom(callId, userId);
            break;
          }

          case 'call:offer':
          case 'call:answer':
          case 'call:ice': {
            const { callId, targetUserId, data } = msg.payload || {};
            if (!callId || !targetUserId || !data) return;
            sendToUser(targetUserId, msg.event, {
              callId,
              fromUserId: userId,
              data,
            });
            break;
          }

          case 'call:recording_request': {
            const { callId } = msg.payload || {};
            const room = callRooms.get(callId);
            if (!room || !room.participants.has(userId)) return;
            if (!room.channelId) {
              sendToUser(userId, 'call:recording_rejected', {
                callId,
                reason: 'A gravação com consentimento é exclusiva para chamadas dentro de canais.',
              });
              return;
            }
            const requester = room.participants.get(userId)!;
            room.recordingState.requestedByUserId = userId;
            room.recordingState.requestedByName = requester.displayName;
            room.recordingState.consents.clear();
            room.recordingState.consents.set(userId, true);

            if (room.participants.size === 1) {
              room.recordingState.active = true;
              room.recordingState.authorizedByNames = [requester.displayName];
              broadcastToRoom(callId, 'call:recording_started', {
                callId,
                authorizedByNames: room.recordingState.authorizedByNames,
                requestedByName: requester.displayName,
              });
            } else {
              broadcastToRoom(callId, 'call:recording_consent_prompt', {
                callId,
                requestedByUserId: userId,
                requestedByName: requester.displayName,
                participantCount: room.participants.size,
              });
            }
            break;
          }

          case 'call:recording_consent': {
            const { callId, consent } = msg.payload || {};
            const room = callRooms.get(callId);
            if (!room || !room.participants.has(userId)) return;
            const participant = room.participants.get(userId)!;

            if (!consent) {
              room.recordingState.active = false;
              room.recordingState.consents.clear();
              room.recordingState.authorizedByNames = [];
              broadcastToRoom(callId, 'call:recording_rejected', {
                callId,
                rejectedBy: participant.displayName,
                reason: `${participant.displayName} não autorizou a gravação. A gravação não foi iniciada.`,
              });
              return;
            }

            room.recordingState.consents.set(userId, true);
            const allConsented = Array.from(room.participants.keys()).every(
              (pid) => room.recordingState.consents.get(pid) === true
            );
            if (allConsented) {
              room.recordingState.active = true;
              room.recordingState.authorizedByNames = Array.from(room.participants.values()).map(
                (p) => p.displayName
              );
              broadcastToRoom(callId, 'call:recording_started', {
                callId,
                authorizedByNames: room.recordingState.authorizedByNames,
                requestedByName: room.recordingState.requestedByName,
              });
            } else {
              broadcastToRoom(callId, 'call:recording_consent_progress', {
                callId,
                consentedCount: room.recordingState.consents.size,
                totalCount: room.participants.size,
              });
            }
            break;
          }

          case 'call:recording_stop': {
            const { callId } = msg.payload || {};
            const room = callRooms.get(callId);
            if (!room) return;
            room.recordingState.active = false;
            broadcastToRoom(callId, 'call:recording_stopped', {
              callId,
              stoppedByName: room.participants.get(userId)?.displayName || 'Participante',
            });
            break;
          }
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    ws.on('close', () => {
      if (ws.userId) {
        const set = userSockets.get(ws.userId);
        if (set) {
          set.delete(ws);
          if (set.size === 0) {
            userSockets.delete(ws.userId);
            for (const callId of callRooms.keys()) {
              removeParticipantFromRoom(callId, ws.userId);
            }
          }
        }
      }
    });
  });
}

function authenticateSocket(ws: AuthenticatedSocket, token: string): void {
  const now = new Date().toISOString();
  const session = db
    .prepare(
      `SELECT s.userId, u.displayName FROM sessions s JOIN users u ON u.id = s.userId WHERE s.token = ? AND s.expiresAt > ? AND u.isBanned = 0`
    )
    .get(token, now) as { userId: string; displayName: string } | undefined;

  if (!session) return;

  ws.userId = session.userId;
  ws.displayName = session.displayName;
  if (!userSockets.has(session.userId)) {
    userSockets.set(session.userId, new Set());
  }
  userSockets.get(session.userId)!.add(ws);
  ws.send(JSON.stringify({ event: 'auth:ok', payload: { userId: session.userId } }));
}

function removeParticipantFromRoom(callId: string, userId: string): void {
  const room = callRooms.get(callId);
  if (!room || !room.participants.has(userId)) return;
  room.participants.delete(userId);
  db.prepare(`UPDATE call_participants SET status = 'left' WHERE callId = ? AND userId = ?`).run(
    callId,
    userId
  );
  broadcastToRoom(callId, 'call:participant_left', { callId, userId });

  if (room.participants.size === 0) {
    callRooms.delete(callId);
    db.prepare(`UPDATE calls SET status = 'ended', endedAt = ? WHERE id = ?`).run(
      new Date().toISOString(),
      callId
    );
  }
}
