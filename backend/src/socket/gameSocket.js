const crypto = require('crypto');
const {
  WHITE,
  BLACK,
  createInitialBoard,
  getLegalMoves,
  matchLegalMove,
  applyMove,
} = require('../game/russianDraughts');
const { chooseBotMove } = require('../game/bot');
const { recordGameResult } = require('../routes/stats');

const rooms = new Map(); // roomId -> GameRoom
const roomCodeToId = new Map(); // roomCode -> roomId
const matchmakingQueue = []; // [{ socketId, user }]

function generateRoomId() {
  return crypto.randomUUID();
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}

function getUniqueRoomCode() {
  let code = generateRoomCode();
  while (roomCodeToId.has(code)) {
    code = generateRoomCode();
  }
  return code;
}

function buildPlayerInfo(socket, fallbackName) {
  if (socket.user) {
    return {
      userId: socket.user.id,
      username: socket.user.username,
      socketId: socket.id,
      isBot: false,
      connected: true,
    };
  }
  return {
    userId: null,
    username: fallbackName || `Mehmon_${socket.id.slice(0, 4)}`,
    socketId: socket.id,
    isBot: false,
    connected: true,
  };
}

function buildBotInfo(difficulty) {
  const labels = {
    easy: 'Bot (Oson)',
    medium: 'Bot (O‘rtacha)',
    hard: 'Bot (Qiyin)',
  };
  return {
    userId: null,
    username: labels[difficulty] || 'Bot',
    socketId: null,
    isBot: true,
    connected: true,
  };
}

function serializeRoomState(room) {
  const legalMoves =
    room.status === 'active' ? getLegalMoves(room.board, room.turn) : [];

  return {
    roomId: room.id,
    roomCode: room.roomCode || null,
    mode: room.mode,
    difficulty: room.difficulty || null,
    status: room.status,
    board: room.board,
    turn: room.turn,
    legalMoves,
    lastMove: room.lastMove,
    movesCount: room.movesCount,
    players: {
      w: {
        userId: room.players.w?.userId || null,
        username: room.players.w?.username || 'Kutilmoqda...',
        isBot: Boolean(room.players.w?.isBot),
        connected: Boolean(room.players.w?.connected),
      },
      b: {
        userId: room.players.b?.userId || null,
        username: room.players.b?.username || 'Kutilmoqda...',
        isBot: Boolean(room.players.b?.isBot),
        connected: Boolean(room.players.b?.connected),
      },
    },
    winner: room.winner,
    reason: room.reason,
  };
}

function getPlayerColorInRoom(room, socket) {
  if (room.players.w && !room.players.w.isBot) {
    if (
      room.players.w.socketId === socket.id ||
      (socket.user && room.players.w.userId === socket.user.id)
    ) {
      return WHITE;
    }
  }
  if (room.players.b && !room.players.b.isBot) {
    if (
      room.players.b.socketId === socket.id ||
      (socket.user && room.players.b.userId === socket.user.id)
    ) {
      return BLACK;
    }
  }
  return null;
}

async function finishGame(io, room, winner, reason) {
  if (room.status === 'finished') return;
  room.status = 'finished';
  room.winner = winner;
  room.reason = reason;

  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
  if (room.disconnectTimers) {
    for (const timer of Object.values(room.disconnectTimers)) {
      if (timer) clearTimeout(timer);
    }
  }

  const state = serializeRoomState(room);
  io.to(room.id).emit('game:state', state);
  io.to(room.id).emit('game:over', {
    roomId: room.id,
    winner,
    reason,
    movesCount: room.movesCount,
  });

  await recordGameResult({
    gameId: room.id,
    whiteUserId: room.players.w?.userId || null,
    blackUserId: room.players.b?.userId || null,
    mode: room.mode,
    winner,
    reason,
    movesCount: room.movesCount,
  });

  // Tugagan xonani ma'lum vaqtdan keyin xotiradan tozalash
  setTimeout(() => {
    if (room.roomCode) roomCodeToId.delete(room.roomCode);
    rooms.delete(room.id);
  }, 5 * 60 * 1000);
}

function scheduleBotTurn(io, room) {
  if (room.status !== 'active' || room.mode !== 'bot') return;
  const currentPlayer = room.players[room.turn];
  if (!currentPlayer || !currentPlayer.isBot) return;

  room.botTimer = setTimeout(async () => {
    room.botTimer = null;
    if (room.status !== 'active') return;

    const botMove = chooseBotMove(
      room.board,
      room.turn,
      room.difficulty,
      room.noProgressCount
    );

    if (!botMove) {
      const winner = room.turn === WHITE ? 'black' : 'white';
      await finishGame(io, room, winner, 'no_moves');
      return;
    }

    const result = applyMove(
      room.board,
      botMove,
      room.turn,
      room.noProgressCount
    );

    room.board = result.board;
    room.turn = result.nextTurn;
    room.noProgressCount = result.noProgressCount;
    room.movesCount += 1;
    room.lastMove = botMove;

    if (result.isOver) {
      await finishGame(io, room, result.winner, result.reason);
    } else {
      io.to(room.id).emit('game:state', serializeRoomState(room));
    }
  }, 400);
}

function removeFromQueue(socketId) {
  const index = matchmakingQueue.findIndex((item) => item.socketId === socketId);
  if (index !== -1) {
    matchmakingQueue.splice(index, 1);
    return true;
  }
  return false;
}

function initGameSocket(io) {
  io.on('connection', (socket) => {
    // 1. Bot bilan o'yin boshlash
    socket.on('game:start_bot', (payload = {}, callback) => {
      try {
        removeFromQueue(socket.id);

        const requestedColor = payload.color || 'w';
        const difficulty = ['easy', 'medium', 'hard'].includes(
          payload.difficulty
        )
          ? payload.difficulty
          : 'medium';

        let humanColor = WHITE;
        if (requestedColor === 'b') humanColor = BLACK;
        else if (requestedColor === 'random') {
          humanColor = Math.random() < 0.5 ? WHITE : BLACK;
        }
        const botColor = humanColor === WHITE ? BLACK : WHITE;

        const roomId = generateRoomId();
        const room = {
          id: roomId,
          roomCode: null,
          mode: 'bot',
          difficulty,
          status: 'active',
          board: createInitialBoard(),
          turn: WHITE,
          noProgressCount: 0,
          movesCount: 0,
          lastMove: null,
          players: {
            [humanColor]: buildPlayerInfo(socket, 'Siz'),
            [botColor]: buildBotInfo(difficulty),
          },
          winner: null,
          reason: null,
          botTimer: null,
          disconnectTimers: {},
        };

        rooms.set(roomId, room);
        socket.join(roomId);

        const state = serializeRoomState(room);
        socket.emit('game:started', {
          ...state,
          yourColor: humanColor,
        });

        if (typeof callback === 'function') {
          callback({ ok: true, roomId, yourColor: humanColor, state });
        }

        if (botColor === WHITE) {
          scheduleBotTurn(io, room);
        }
      } catch (err) {
        console.error('game:start_bot xatosi:', err);
        if (typeof callback === 'function') {
          callback({ ok: false, error: 'Bot o‘yinini boshlashda xatolik' });
        }
      }
    });

    // 2. Matchmaking navbatiga qo'shilish
    socket.on('matchmaking:join', (_, callback) => {
      removeFromQueue(socket.id);

      // O'ziga o'zi tushib qolmasligi uchun tekshirish
      const opponentIdx = matchmakingQueue.findIndex((entry) => {
        if (entry.socketId === socket.id) return false;
        if (socket.user && entry.user && entry.user.id === socket.user.id) {
          return false;
        }
        return Boolean(io.sockets.sockets.get(entry.socketId));
      });

      if (opponentIdx === -1) {
        matchmakingQueue.push({
          socketId: socket.id,
          user: socket.user || null,
        });
        socket.emit('matchmaking:waiting', {
          message: 'Raqib qidirilmoqda...',
        });
        if (typeof callback === 'function') {
          callback({ ok: true, waiting: true });
        }
        return;
      }

      const opponentEntry = matchmakingQueue.splice(opponentIdx, 1)[0];
      const opponentSocket = io.sockets.sockets.get(opponentEntry.socketId);
      if (!opponentSocket) {
        matchmakingQueue.push({
          socketId: socket.id,
          user: socket.user || null,
        });
        socket.emit('matchmaking:waiting', {
          message: 'Raqib qidirilmoqda...',
        });
        return;
      }

      const firstIsWhite = Math.random() < 0.5;
      const whiteSocket = firstIsWhite ? socket : opponentSocket;
      const blackSocket = firstIsWhite ? opponentSocket : socket;

      const roomId = generateRoomId();
      const room = {
        id: roomId,
        roomCode: null,
        mode: 'matchmaking',
        status: 'active',
        board: createInitialBoard(),
        turn: WHITE,
        noProgressCount: 0,
        movesCount: 0,
        lastMove: null,
        players: {
          w: buildPlayerInfo(whiteSocket, 'Oq tosh'),
          b: buildPlayerInfo(blackSocket, 'Qora tosh'),
        },
        winner: null,
        reason: null,
        disconnectTimers: {},
      };

      rooms.set(roomId, room);
      whiteSocket.join(roomId);
      blackSocket.join(roomId);

      const state = serializeRoomState(room);
      whiteSocket.emit('game:started', { ...state, yourColor: WHITE });
      blackSocket.emit('game:started', { ...state, yourColor: BLACK });

      if (typeof callback === 'function') {
        callback({
          ok: true,
          waiting: false,
          roomId,
          yourColor: firstIsWhite ? WHITE : BLACK,
        });
      }
    });

    socket.on('matchmaking:leave', (_, callback) => {
      const removed = removeFromQueue(socket.id);
      socket.emit('matchmaking:left');
      if (typeof callback === 'function') {
        callback({ ok: true, removed });
      }
    });

    // 3. Do'st uchun havola (xona) yaratish
    socket.on('room:create', (payload = {}, callback) => {
      removeFromQueue(socket.id);

      const requestedColor = payload.color || 'w';
      let hostColor = WHITE;
      if (requestedColor === 'b') hostColor = BLACK;
      else if (requestedColor === 'random') {
        hostColor = Math.random() < 0.5 ? WHITE : BLACK;
      }

      const roomId = generateRoomId();
      const roomCode = getUniqueRoomCode();
      const clientUrl = (process.env.CLIENT_URL || 'http://localhost:5173').replace(
        /\/$/,
        ''
      );

      const room = {
        id: roomId,
        roomCode,
        mode: 'friend',
        status: 'waiting',
        board: createInitialBoard(),
        turn: WHITE,
        noProgressCount: 0,
        movesCount: 0,
        lastMove: null,
        players: {
          [hostColor]: buildPlayerInfo(socket, 'Mezbon'),
          [hostColor === WHITE ? BLACK : WHITE]: null,
        },
        hostColor,
        winner: null,
        reason: null,
        disconnectTimers: {},
      };

      rooms.set(roomId, room);
      roomCodeToId.set(roomCode, roomId);
      socket.join(roomId);

      const responseData = {
        roomId,
        roomCode,
        yourColor: hostColor,
        shareUrl: `${clientUrl}/play?room=${roomCode}`,
      };

      socket.emit('room:created', responseData);
      if (typeof callback === 'function') {
        callback({ ok: true, ...responseData });
      }
    });

    // 4. Do'st xonasiga kod/havola orqali qo'shilish
    socket.on('room:join', (payload = {}, callback) => {
      const roomCode = String(payload.roomCode || '')
        .trim()
        .toUpperCase();
      const roomId = payload.roomId || roomCodeToId.get(roomCode);
      const room = roomId ? rooms.get(roomId) : null;

      if (!room) {
        const error = 'Xona topilmadi yoki muddati tugagan';
        socket.emit('game:error', { error });
        if (typeof callback === 'function') callback({ ok: false, error });
        return;
      }

      // Qayta ulanish (rejoin) holati
      const existingColor = getPlayerColorInRoom(room, socket);
      if (existingColor) {
        room.players[existingColor].socketId = socket.id;
        room.players[existingColor].connected = true;
        if (room.disconnectTimers?.[existingColor]) {
          clearTimeout(room.disconnectTimers[existingColor]);
          delete room.disconnectTimers[existingColor];
        }
        socket.join(room.id);
        const state = serializeRoomState(room);
        socket.emit('game:started', { ...state, yourColor: existingColor });
        if (typeof callback === 'function') {
          callback({ ok: true, yourColor: existingColor, state });
        }
        return;
      }

      if (room.status !== 'waiting') {
        const error = 'Bu xonada o‘yin allaqachon boshlangan';
        socket.emit('game:error', { error });
        if (typeof callback === 'function') callback({ ok: false, error });
        return;
      }

      removeFromQueue(socket.id);

      const guestColor = room.hostColor === WHITE ? BLACK : WHITE;
      room.players[guestColor] = buildPlayerInfo(socket, 'Mehmon');
      room.status = 'active';
      socket.join(room.id);

      const state = serializeRoomState(room);
      const hostPlayer = room.players[room.hostColor];
      if (hostPlayer?.socketId) {
        io.to(hostPlayer.socketId).emit('game:started', {
          ...state,
          yourColor: room.hostColor,
        });
      }
      socket.emit('game:started', { ...state, yourColor: guestColor });

      if (typeof callback === 'function') {
        callback({ ok: true, yourColor: guestColor, state });
      }
    });

    // 5. Yurish qilish
    socket.on('game:move', async (payload = {}, callback) => {
      try {
        const { roomId, move } = payload;
        const moveInput = move || {
          from: payload.from,
          to: payload.to,
          path: payload.path,
        };

        const room = rooms.get(roomId);
        if (!room || room.status !== 'active') {
          const error = 'Faol o‘yin topilmadi';
          if (typeof callback === 'function') callback({ ok: false, error });
          return;
        }

        const playerColor = getPlayerColorInRoom(room, socket);
        if (!playerColor) {
          const error = 'Siz bu o‘yin ishtirokchisi emassiz';
          if (typeof callback === 'function') callback({ ok: false, error });
          return;
        }

        if (room.turn !== playerColor) {
          const error = 'Hozir sizning navbatingiz emas';
          if (typeof callback === 'function') callback({ ok: false, error });
          return;
        }

        const legalMoves = getLegalMoves(room.board, room.turn);
        const matched = matchLegalMove(legalMoves, moveInput);

        if (!matched) {
          const error =
            'Noto‘g‘ri yurish (majburiy urish yoki qoidalarni tekshiring)';
          socket.emit('game:error', { error });
          if (typeof callback === 'function') callback({ ok: false, error });
          return;
        }

        const result = applyMove(
          room.board,
          matched,
          room.turn,
          room.noProgressCount
        );

        room.board = result.board;
        room.turn = result.nextTurn;
        room.noProgressCount = result.noProgressCount;
        room.movesCount += 1;
        room.lastMove = matched;

        if (result.isOver) {
          await finishGame(io, room, result.winner, result.reason);
          if (typeof callback === 'function') {
            callback({ ok: true, state: serializeRoomState(room) });
          }
          return;
        }

        const state = serializeRoomState(room);
        io.to(room.id).emit('game:state', state);

        if (typeof callback === 'function') {
          callback({ ok: true, state });
        }

        if (room.mode === 'bot') {
          scheduleBotTurn(io, room);
        }
      } catch (err) {
        console.error('game:move xatosi:', err);
        if (typeof callback === 'function') {
          callback({ ok: false, error: 'Yurishni bajarishda xatolik' });
        }
      }
    });

    // 6. Taslim bo'lish
    socket.on('game:resign', async (payload = {}, callback) => {
      const room = rooms.get(payload.roomId);
      if (!room || room.status !== 'active') {
        if (typeof callback === 'function') {
          callback({ ok: false, error: 'Faol o‘yin topilmadi' });
        }
        return;
      }

      const playerColor = getPlayerColorInRoom(room, socket);
      if (!playerColor) {
        if (typeof callback === 'function') {
          callback({ ok: false, error: 'Ruxsat yo‘q' });
        }
        return;
      }

      const winner = playerColor === WHITE ? 'black' : 'white';
      await finishGame(io, room, winner, 'resign');

      if (typeof callback === 'function') {
        callback({ ok: true });
      }
    });

    // 7. Durang taklifi
    socket.on('game:draw_offer', (payload = {}) => {
      const room = rooms.get(payload.roomId);
      if (!room || room.status !== 'active' || room.mode === 'bot') return;

      const playerColor = getPlayerColorInRoom(room, socket);
      if (!playerColor) return;

      const opponentColor = playerColor === WHITE ? BLACK : WHITE;
      const opponent = room.players[opponentColor];
      if (opponent?.socketId) {
        io.to(opponent.socketId).emit('game:draw_offered', {
          roomId: room.id,
          fromColor: playerColor,
        });
      }
    });

    socket.on('game:draw_respond', async (payload = {}) => {
      const room = rooms.get(payload.roomId);
      if (!room || room.status !== 'active' || room.mode === 'bot') return;

      const playerColor = getPlayerColorInRoom(room, socket);
      if (!playerColor) return;

      if (payload.accept) {
        await finishGame(io, room, 'draw', 'draw_agreement');
      } else {
        const opponentColor = playerColor === WHITE ? BLACK : WHITE;
        const opponent = room.players[opponentColor];
        if (opponent?.socketId) {
          io.to(opponent.socketId).emit('game:draw_declined', {
            roomId: room.id,
          });
        }
      }
    });

    // 8. Joriy o'yin holatini olish
    socket.on('game:get_state', (payload = {}, callback) => {
      const room = rooms.get(payload.roomId);
      if (!room) {
        if (typeof callback === 'function') {
          callback({ ok: false, error: 'Xona topilmadi' });
        }
        return;
      }
      const state = serializeRoomState(room);
      if (typeof callback === 'function') {
        callback({
          ok: true,
          yourColor: getPlayerColorInRoom(room, socket),
          state,
        });
      }
    });

    // 9. Uzilish (disconnect)
    socket.on('disconnect', () => {
      removeFromQueue(socket.id);

      for (const room of rooms.values()) {
        if (room.status === 'waiting') {
          const color = getPlayerColorInRoom(room, socket);
          if (color) {
            if (room.roomCode) roomCodeToId.delete(room.roomCode);
            rooms.delete(room.id);
          }
          continue;
        }

        if (room.status !== 'active') continue;

        const color = getPlayerColorInRoom(room, socket);
        if (!color) continue;

        room.players[color].connected = false;
        io.to(room.id).emit('game:player_disconnected', {
          roomId: room.id,
          color,
        });

        if (room.mode === 'bot') {
          // Bot o'yinida 15 soniya ichida qaytmasa yakunlash
          room.disconnectTimers[color] = setTimeout(() => {
            if (room.status === 'active' && !room.players[color].connected) {
              const winner = color === WHITE ? 'black' : 'white';
              finishGame(io, room, winner, 'disconnect');
            }
          }, 15000);
        } else {
          // PvP o'yinida 15 soniyalik qayta ulanish imkoniyati
          room.disconnectTimers[color] = setTimeout(() => {
            if (room.status === 'active' && !room.players[color].connected) {
              const winner = color === WHITE ? 'black' : 'white';
              finishGame(io, room, winner, 'disconnect');
            }
          }, 15000);
        }
      }
    });
  });
}

module.exports = {
  initGameSocket,
};
