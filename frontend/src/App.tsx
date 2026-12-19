import React, { useEffect, useRef, useState } from 'react';
import {
  fetchCurrentUser,
  getStoredToken,
  setStoredToken,
} from './api/client';
import { AuthForm } from './components/AuthForm';
import { Board } from './components/Board';
import { StatsPanel } from './components/StatsPanel';
import {
  disconnectSocket,
  getSocket,
  reconnectSocketWithToken,
} from './socket/socket';
import type {
  BotDifficulty,
  GameState,
  LegalMove,
  PieceColor,
  User,
} from './types/game';

const EMPTY_BOARD = Array.from({ length: 8 }, (_, r) =>
  Array.from({ length: 8 }, (_, c) => {
    const dark = (r + c) % 2 === 1;
    if (!dark) return null;
    if (r < 3) return { color: 'b' as const, isKing: false };
    if (r > 4) return { color: 'w' as const, isKing: false };
    return null;
  })
);

function translateReason(reason: string | null): string {
  switch (reason) {
    case 'no_pieces':
      return 'Barcha toshlar urib olindi';
    case 'no_moves':
      return 'Yurish imkoniyati qolmadi';
    case 'resign':
      return 'Raqib taslim bo‘ldi';
    case 'disconnect':
      return 'Raqib aloqadan uzildi';
    case 'draw_agreement':
      return 'O‘zaro kelishuv bilan durang';
    case 'thirty_move_rule':
      return '30 yurish qoidasi bo‘yicha durang';
    default:
      return 'O‘yin yakunlandi';
  }
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const [connected, setConnected] = useState(false);
  const [game, setGame] = useState<GameState | null>(null);
  const [yourColor, setYourColor] = useState<PieceColor | undefined>(undefined);

  const [botColor, setBotColor] = useState<'w' | 'b' | 'random'>('w');
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('medium');

  const [isSearchingMatch, setIsSearchingMatch] = useState(false);
  const [waitingRoom, setWaitingRoom] = useState<{
    roomCode: string;
    shareUrl: string;
  } | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const [drawOfferedFrom, setDrawOfferedFrom] = useState<PieceColor | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statsRefresh, setStatsRefresh] = useState(0);

  const pendingRoomJoinRef = useRef<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) {
      pendingRoomJoinRef.current = roomParam.trim().toUpperCase();
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function checkAuth() {
      const token = getStoredToken();
      if (!token) {
        setAuthChecked(true);
        return;
      }
      try {
        const res = await fetchCurrentUser();
        if (!cancelled) setUser(res.user);
      } catch {
        setStoredToken(null);
      } finally {
        if (!cancelled) setAuthChecked(true);
      }
    }
    checkAuth();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!authChecked) return;

    const socket = getSocket();
    if (!socket.connected) {
      socket.connect();
    }

    const onConnect = () => {
      setConnected(true);
      setErrorMsg(null);
      if (pendingRoomJoinRef.current) {
        const code = pendingRoomJoinRef.current;
        pendingRoomJoinRef.current = null;
        socket.emit('room:join', { roomCode: code });
      }
    };

    const onDisconnect = () => {
      setConnected(false);
    };

    const onGameStarted = (state: GameState) => {
      setIsSearchingMatch(false);
      setWaitingRoom(null);
      setDrawOfferedFrom(null);
      setErrorMsg(null);
      setNotice(null);
      setGame(state);
      if (state.yourColor) {
        setYourColor(state.yourColor);
      }
    };

    const onGameState = (state: GameState) => {
      setGame((prev) => ({
        ...state,
        yourColor: state.yourColor || prev?.yourColor,
      }));
    };

    const onGameOver = (payload: {
      winner: GameState['winner'];
      reason: string | null;
    }) => {
      setDrawOfferedFrom(null);
      setStatsRefresh((n) => n + 1);
      setGame((prev) =>
        prev
          ? {
              ...prev,
              status: 'finished',
              winner: payload.winner,
              reason: payload.reason,
              legalMoves: [],
            }
          : prev
      );
    };

    const onMatchWaiting = () => {
      setIsSearchingMatch(true);
      setNotice('Raqib qidirilmoqda...');
    };

    const onMatchLeft = () => {
      setIsSearchingMatch(false);
      setNotice(null);
    };

    const onRoomCreated = (data: {
      roomCode: string;
      shareUrl: string;
      yourColor: PieceColor;
    }) => {
      setWaitingRoom({ roomCode: data.roomCode, shareUrl: data.shareUrl });
      setYourColor(data.yourColor);
      setNotice(null);
      setErrorMsg(null);
    };

    const onDrawOffered = (data: { fromColor: PieceColor }) => {
      setDrawOfferedFrom(data.fromColor);
    };

    const onDrawDeclined = () => {
      setNotice('Raqib durang taklifini rad etdi.');
    };

    const onPlayerDisconnected = () => {
      setNotice('Raqib aloqadan uzildi. Qayta ulanishi kutilmoqda (15s)...');
    };

    const onGameError = (data: { error: string }) => {
      setErrorMsg(data.error);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('game:started', onGameStarted);
    socket.on('game:state', onGameState);
    socket.on('game:over', onGameOver);
    socket.on('matchmaking:waiting', onMatchWaiting);
    socket.on('matchmaking:left', onMatchLeft);
    socket.on('room:created', onRoomCreated);
    socket.on('game:draw_offered', onDrawOffered);
    socket.on('game:draw_declined', onDrawDeclined);
    socket.on('game:player_disconnected', onPlayerDisconnected);
    socket.on('game:error', onGameError);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('game:started', onGameStarted);
      socket.off('game:state', onGameState);
      socket.off('game:over', onGameOver);
      socket.off('matchmaking:waiting', onMatchWaiting);
      socket.off('matchmaking:left', onMatchLeft);
      socket.off('room:created', onRoomCreated);
      socket.off('game:draw_offered', onDrawOffered);
      socket.off('game:draw_declined', onDrawDeclined);
      socket.off('game:player_disconnected', onPlayerDisconnected);
      socket.off('game:error', onGameError);
    };
  }, [authChecked]);

  function handleAuthSuccess(loggedInUser: User) {
    setUser(loggedInUser);
    setShowAuthModal(false);
    setStatsRefresh((n) => n + 1);
    reconnectSocketWithToken();
  }

  function handleLogout() {
    setStoredToken(null);
    setUser(null);
    setGame(null);
    setWaitingRoom(null);
    setIsSearchingMatch(false);
    disconnectSocket();
    reconnectSocketWithToken();
  }

  function startBotGame() {
    setErrorMsg(null);
    getSocket().emit('game:start_bot', {
      color: botColor,
      difficulty: botDifficulty,
    });
  }

  function toggleMatchmaking() {
    setErrorMsg(null);
    if (isSearchingMatch) {
      getSocket().emit('matchmaking:leave');
    } else {
      getSocket().emit('matchmaking:join');
    }
  }

  function createFriendRoom() {
    setErrorMsg(null);
    getSocket().emit('room:create', { color: 'random' });
  }

  function joinFriendRoom(e: React.FormEvent) {
    e.preventDefault();
    const code = joinCodeInput.trim().toUpperCase();
    if (!code) return;
    setErrorMsg(null);
    getSocket().emit('room:join', { roomCode: code });
  }

  function copyShareLink() {
    if (!waitingRoom) return;
    const url = `${window.location.origin}/?room=${waitingRoom.roomCode}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    });
  }

  function handleMove(move: LegalMove) {
    if (!game) return;
    setErrorMsg(null);
    getSocket().emit('game:move', {
      roomId: game.roomId,
      move,
    });
  }

  function handleResign() {
    if (!game) return;
    getSocket().emit('game:resign', { roomId: game.roomId });
  }

  function handleOfferDraw() {
    if (!game) return;
    getSocket().emit('game:draw_offer', { roomId: game.roomId });
    setNotice('Durang taklifi yuborildi.');
  }

  function handleDrawResponse(accept: boolean) {
    if (!game) return;
    getSocket().emit('game:draw_respond', { roomId: game.roomId, accept });
    setDrawOfferedFrom(null);
  }

  function resetToLobby() {
    setGame(null);
    setYourColor(undefined);
    setWaitingRoom(null);
    setDrawOfferedFrom(null);
    setNotice(null);
    setErrorMsg(null);
    if (window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }

  const activeColor = game?.yourColor || yourColor || 'w';
  const topColor: PieceColor = activeColor === 'w' ? 'b' : 'w';
  const bottomColor: PieceColor = activeColor;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-icon">♟</span>
          <div>
            <h1>Rus Shashkasi</h1>
            <span className="subtitle">8×8 Klassik Onlayn O‘yin</span>
          </div>
        </div>

        <div className="topbar-actions">
          <span
            className={`conn-pill ${connected ? 'conn-on' : 'conn-off'}`}
          >
            {connected ? 'Serverga ulangan' : 'Ulanmoqda...'}
          </span>

          {user ? (
            <div className="user-pill">
              <span>
                <strong>{user.username}</strong> ({user.rating})
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleLogout}
              >
                Chiqish
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setShowAuthModal((v) => !v)}
            >
              {showAuthModal ? 'Yopish' : 'Kirish / Ro‘yxatdan o‘tish'}
            </button>
          )}
        </div>
      </header>

      <main className="main-layout">
        <section className="board-column">
          {errorMsg && <div className="error-banner">{errorMsg}</div>}
          {notice && <div className="info-banner">{notice}</div>}

          {drawOfferedFrom && game?.status === 'active' && (
            <div className="draw-banner">
              <span>Raqib durang taklif qilmoqda. Qabul qilasizmi?</span>
              <div className="draw-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleDrawResponse(true)}
                >
                  Ha, durang
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => handleDrawResponse(false)}
                >
                  Rad etish
                </button>
              </div>
            </div>
          )}

          {game ? (
            <>
              <div
                className={`player-bar ${
                  game.status === 'active' && game.turn === topColor
                    ? 'player-active'
                    : ''
                }`}
              >
                <div className="player-info">
                  <span
                    className={`color-dot ${
                      topColor === 'w' ? 'dot-white' : 'dot-black'
                    }`}
                  />
                  <span>{game.players[topColor].username}</span>
                </div>
                {game.status === 'active' && game.turn === topColor && (
                  <span className="turn-tag">Navbat</span>
                )}
              </div>

              <Board
                board={game.board}
                turn={game.turn}
                yourColor={activeColor}
                legalMoves={game.legalMoves}
                lastMove={game.lastMove}
                disabled={game.status !== 'active'}
                onMove={handleMove}
              />

              <div
                className={`player-bar ${
                  game.status === 'active' && game.turn === bottomColor
                    ? 'player-active'
                    : ''
                }`}
              >
                <div className="player-info">
                  <span
                    className={`color-dot ${
                      bottomColor === 'w' ? 'dot-white' : 'dot-black'
                    }`}
                  />
                  <span>{game.players[bottomColor].username} (Siz)</span>
                </div>
                {game.status === 'active' && game.turn === bottomColor && (
                  <span className="turn-tag">Sizning navbatingiz</span>
                )}
              </div>

              {game.status === 'active' ? (
                <div className="game-controls">
                  {game.mode !== 'bot' && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={handleOfferDraw}
                    >
                      Durang taklif qilish
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={handleResign}
                  >
                    Taslim bo‘lish
                  </button>
                </div>
              ) : (
                <div className="card game-over-card">
                  <h3>
                    {game.winner === 'draw'
                      ? 'Durang!'
                      : (game.winner === 'white' && activeColor === 'w') ||
                        (game.winner === 'black' && activeColor === 'b')
                      ? 'Tabriklaymiz, siz g‘alaba qozondingiz!'
                      : 'Mag‘lubiyat!'}
                  </h3>
                  <p>{translateReason(game.reason)}</p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={resetToLobby}
                  >
                    Bosh menyuga qaytish
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="lobby-board-preview">
              <Board
                board={EMPTY_BOARD}
                turn="w"
                legalMoves={[]}
                lastMove={null}
                disabled
                onMove={() => {}}
              />
            </div>
          )}
        </section>

        <aside className="sidebar-column">
          {showAuthModal && !user && <AuthForm onSuccess={handleAuthSuccess} />}

          {!game && (
            <div className="card mode-card">
              <h3>O‘yin rejimini tanlang</h3>

              <div className="mode-section">
                <h4>1. Botga qarshi</h4>
                <div className="row-controls">
                  <select
                    value={botDifficulty}
                    onChange={(e) =>
                      setBotDifficulty(e.target.value as BotDifficulty)
                    }
                  >
                    <option value="easy">Oson</option>
                    <option value="medium">O‘rtacha</option>
                    <option value="hard">Qiyin</option>
                  </select>
                  <select
                    value={botColor}
                    onChange={(e) =>
                      setBotColor(e.target.value as 'w' | 'b' | 'random')
                    }
                  >
                    <option value="w">Oq toshlar</option>
                    <option value="b">Qora toshlar</option>
                    <option value="random">Tasodifiy</option>
                  </select>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={startBotGame}
                  disabled={!connected}
                >
                  Bot bilan o‘ynash
                </button>
              </div>

              <div className="mode-section">
                <h4>2. Tasodifiy raqib (Matchmaking)</h4>
                <button
                  type="button"
                  className={`btn ${
                    isSearchingMatch ? 'btn-danger' : 'btn-secondary'
                  }`}
                  onClick={toggleMatchmaking}
                  disabled={!connected}
                >
                  {isSearchingMatch ? 'Qidiruvni to‘xtatish' : 'Raqib topish'}
                </button>
              </div>

              <div className="mode-section">
                <h4>3. Do‘st bilan o‘ynash</h4>
                {waitingRoom ? (
                  <div className="invite-box">
                    <p>
                      Xona kodi: <strong>{waitingRoom.roomCode}</strong>
                    </p>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={copyShareLink}
                    >
                      {copiedLink ? 'Nusxalandi!' : 'Taklif havolasini nusxalash'}
                    </button>
                    <span className="muted-text">
                      Do‘stingiz ulanishini kutmoqdasiz...
                    </span>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={createFriendRoom}
                      disabled={!connected}
                    >
                      Taklif havolasi yaratish
                    </button>
                    <form onSubmit={joinFriendRoom} className="join-form">
                      <input
                        type="text"
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value)}
                        placeholder="Xona kodi (masalan: A7K9P2)"
                        maxLength={8}
                      />
                      <button
                        type="submit"
                        className="btn btn-primary btn-sm"
                        disabled={!connected}
                      >
                        Kirish
                      </button>
                    </form>
                  </>
                )}
              </div>
            </div>
          )}

          <StatsPanel user={user} refreshTrigger={statsRefresh} />
        </aside>
      </main>
    </div>
  );
}
