import express from 'express';
import http from 'http';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import { RoomStore } from './src/server/roomStore';
import { Channel, ClientEvent, ServerEvent } from './src/shared/types';

interface SocketMeta {
  ws: WebSocket;
  roomCode?: string;
  memberId?: string;
}

const PORT = 3000;
const store = new RoomStore();

async function startServer() {
  const app = express();
  app.use(express.json());

  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  // REST API endpoints for room discovery, creation, and joining (with 6-member limit)
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const summary = store.getRoomSummary(req.params.code);
    if (!summary) {
      res.status(404).json({ error: 'Bu oda koduna sahip bir sohbet odası bulunamadı.' });
      return;
    }
    res.json({ summary });
  });

  app.post('/api/rooms', (req, res) => {
    const { roomName, displayName, color } = req.body ?? {};
    const result = store.createRoom({
      roomName: String(roomName ?? ''),
      displayName: String(displayName ?? ''),
      color,
    });
    if (!result.ok || !result.room || !result.member) {
      res.status(400).json({ error: result.error || 'Oda oluşturulamadı.' });
      return;
    }
    res.status(201).json({
      roomCode: result.room.code,
      member: result.member,
      summary: store.getRoomSummary(result.room.code),
    });
  });

  app.post('/api/rooms/:code/join', (req, res) => {
    const { memberId, displayName, color } = req.body ?? {};
    const result = store.joinRoom(req.params.code, {
      memberId: typeof memberId === 'string' ? memberId : undefined,
      name: String(displayName ?? ''),
      color,
    });
    if (!result.ok || !result.room || !result.member) {
      const status = result.error?.includes('kapasitesine ulaştı') ? 409 : 400;
      res.status(status).json({ error: result.error || 'Odaya katılınamadı.' });
      return;
    }

    // Notify any connected sockets about updated member list (e.g. new member took a seat)
    broadcastToRoom(result.room.code, {
      type: 'presence:update',
      members: result.room.members,
    });

    res.json({
      roomCode: result.room.code,
      member: result.member,
      summary: store.getRoomSummary(result.room.code),
    });
  });

  app.post('/api/rooms/:code/leave', (req, res) => {
    const { memberId } = req.body ?? {};
    if (typeof memberId !== 'string' || !memberId) {
      res.status(400).json({ error: 'Geçersiz üye kimliği.' });
      return;
    }
    const resLeave = store.leaveRoomPermanently(req.params.code, memberId);
    if (resLeave.room) {
      // Clear typing and close sockets for leaving member
      clearTypingForMember(resLeave.room.code, memberId);
      broadcastToRoom(resLeave.room.code, {
        type: 'member:left',
        memberId,
        members: resLeave.room.members,
      });
    }
    res.json({ ok: true });
  });

  // Vite middleware in development, static assets in production
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const clients = new Set<SocketMeta>();
  // roomCode -> channelId -> Set<memberId>
  const typingState = new Map<string, Map<string, Set<string>>>();

  function send(ws: WebSocket, event: ServerEvent) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(event));
    }
  }

  function broadcastToRoom(roomCode: string, event: ServerEvent, channelScope?: Channel) {
    for (const client of clients) {
      if (client.roomCode !== roomCode || !client.memberId) continue;
      if (channelScope?.type === 'dm' && !channelScope.dmParticipants?.includes(client.memberId)) {
        continue;
      }
      send(client.ws, event);
    }
  }

  function getTypingSnapshot(roomCode: string): Record<string, string[]> {
    const roomTyping = typingState.get(roomCode);
    if (!roomTyping) return {};
    const out: Record<string, string[]> = {};
    for (const [channelId, set] of roomTyping.entries()) {
      if (set.size > 0) {
        out[channelId] = Array.from(set);
      }
    }
    return out;
  }

  function setTyping(roomCode: string, channelId: string, memberId: string, isTyping: boolean) {
    let roomMap = typingState.get(roomCode);
    if (!roomMap) {
      roomMap = new Map();
      typingState.set(roomCode, roomMap);
    }
    let chSet = roomMap.get(channelId);
    if (!chSet) {
      chSet = new Set();
      roomMap.set(channelId, chSet);
    }
    const prevHas = chSet.has(memberId);
    if (isTyping) {
      chSet.add(memberId);
    } else {
      chSet.delete(memberId);
    }
    if (prevHas !== chSet.has(memberId)) {
      broadcastToRoom(roomCode, {
        type: 'typing:update',
        channelId,
        memberIds: Array.from(chSet),
      });
    }
  }

  function clearTypingForMember(roomCode: string, memberId: string) {
    const roomMap = typingState.get(roomCode);
    if (!roomMap) return;
    for (const [channelId, chSet] of roomMap.entries()) {
      if (chSet.delete(memberId)) {
        broadcastToRoom(roomCode, {
          type: 'typing:update',
          channelId,
          memberIds: Array.from(chSet),
        });
      }
    }
  }

  function hasOtherActiveSocket(roomCode: string, memberId: string, exclude: SocketMeta): boolean {
    for (const client of clients) {
      if (
        client !== exclude &&
        client.roomCode === roomCode &&
        client.memberId === memberId &&
        client.ws.readyState === WebSocket.OPEN
      ) {
        return true;
      }
    }
    return false;
  }

  wss.on('connection', (ws) => {
    const meta: SocketMeta = { ws };
    clients.add(meta);

    ws.on('message', (raw) => {
      let event: ClientEvent;
      try {
        event = JSON.parse(raw.toString()) as ClientEvent;
      } catch {
        send(ws, { type: 'error', message: 'Geçersiz veri biçimi.' });
        return;
      }

      if (event.type === 'auth:join') {
        const room = store.getRoom(event.roomCode);
        if (!room) {
          send(ws, { type: 'error', message: 'Oda bulunamadı.' });
          return;
        }
        const member = room.members.find((m) => m.id === event.memberId);
        if (!member) {
          send(ws, { type: 'error', message: 'Oturum geçersiz. Lütfen odaya tekrar katılın.' });
          return;
        }

        meta.roomCode = room.code;
        meta.memberId = member.id;
        const updatedMembers = store.setMemberOnline(room.code, member.id, true);

        send(ws, {
          type: 'room:state',
          room: store.getSanitizedRoomForMember(room, member.id),
          typingByChannel: getTypingSnapshot(room.code),
        });

        if (updatedMembers) {
          broadcastToRoom(room.code, {
            type: 'presence:update',
            members: updatedMembers,
          });
        }
        return;
      }

      if (!meta.roomCode || !meta.memberId) {
        send(ws, { type: 'error', message: 'Önce bir odaya bağlanmalısınız.' });
        return;
      }

      const roomCode = meta.roomCode;
      const memberId = meta.memberId;

      switch (event.type) {
        case 'message:send': {
          clearTypingForMember(roomCode, memberId);
          const result = store.addMessage(roomCode, memberId, {
            id: event.id,
            channelId: event.channelId,
            content: event.content,
            replyToId: event.replyToId,
            poll: event.poll,
          });
          if (!result.ok || !result.message || !result.channel) {
            send(ws, { type: 'error', message: result.error || 'Mesaj gönderilemedi.' });
            return;
          }
          broadcastToRoom(
            roomCode,
            { type: 'message:upsert', message: result.message },
            result.channel,
          );
          break;
        }

        case 'message:edit': {
          const res = store.editMessage(roomCode, memberId, event.messageId, event.content);
          if (res.message && res.channel) {
            broadcastToRoom(roomCode, { type: 'message:upsert', message: res.message }, res.channel);
          }
          break;
        }

        case 'message:delete': {
          const res = store.deleteMessage(roomCode, memberId, event.messageId);
          if (res.message && res.channel) {
            broadcastToRoom(roomCode, { type: 'message:upsert', message: res.message }, res.channel);
          }
          break;
        }

        case 'message:react': {
          const res = store.reactMessage(roomCode, memberId, event.messageId, event.emoji);
          if (res.message && res.channel) {
            broadcastToRoom(roomCode, { type: 'message:upsert', message: res.message }, res.channel);
          }
          break;
        }

        case 'message:pin': {
          const res = store.pinMessage(roomCode, memberId, event.messageId);
          if (res.message && res.channel) {
            broadcastToRoom(roomCode, { type: 'message:upsert', message: res.message }, res.channel);
          }
          break;
        }

        case 'poll:vote': {
          const res = store.votePoll(roomCode, memberId, event.messageId, event.optionId);
          if (res.message && res.channel) {
            broadcastToRoom(roomCode, { type: 'message:upsert', message: res.message }, res.channel);
          }
          break;
        }

        case 'typing:set': {
          setTyping(roomCode, event.channelId, memberId, event.isTyping);
          break;
        }

        case 'channel:create': {
          const res = store.createChannel(roomCode, memberId, event.name, event.topic);
          if (!res.ok || !res.channel) {
            send(ws, { type: 'error', message: res.error || 'Kanal oluşturulamadı.' });
            return;
          }
          broadcastToRoom(roomCode, { type: 'channel:upsert', channel: res.channel });
          break;
        }

        case 'dm:open': {
          const res = store.openDm(roomCode, memberId, event.targetMemberId);
          if (!res.ok || !res.channel) {
            send(ws, { type: 'error', message: res.error || 'Özel sohbet açılamadı.' });
            return;
          }
          broadcastToRoom(roomCode, { type: 'channel:upsert', channel: res.channel }, res.channel);
          break;
        }
      }
    });

    ws.on('close', () => {
      clients.delete(meta);
      if (meta.roomCode && meta.memberId) {
        clearTypingForMember(meta.roomCode, meta.memberId);
        if (!hasOtherActiveSocket(meta.roomCode, meta.memberId, meta)) {
          const updated = store.setMemberOnline(meta.roomCode, meta.memberId, false);
          if (updated) {
            broadcastToRoom(meta.roomCode, {
              type: 'presence:update',
              members: updated,
            });
          }
        }
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Altılı sunucusu http://localhost:${PORT} adresinde çalışıyor`);
  });
}

startServer().catch((err) => {
  console.error('Sunucu başlatılamadı:', err);
  process.exit(1);
});
