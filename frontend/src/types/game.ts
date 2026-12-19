export type PieceColor = 'w' | 'b';

export interface Piece {
  color: PieceColor;
  isKing: boolean;
}

export type BoardMatrix = (Piece | null)[][];

export interface Position {
  r: number;
  c: number;
}

export interface LegalMove {
  from: Position;
  to: Position;
  path: Position[];
  captures: Position[];
  promoted: boolean;
}

export type GameMode = 'bot' | 'matchmaking' | 'friend';
export type BotDifficulty = 'easy' | 'medium' | 'hard';
export type GameStatus = 'waiting' | 'active' | 'finished';
export type Winner = 'white' | 'black' | 'draw' | null;

export interface RoomPlayer {
  userId: number | null;
  username: string;
  isBot: boolean;
  connected: boolean;
}

export interface GameState {
  roomId: string;
  roomCode: string | null;
  mode: GameMode;
  difficulty: BotDifficulty | null;
  status: GameStatus;
  board: BoardMatrix;
  turn: PieceColor;
  legalMoves: LegalMove[];
  lastMove: LegalMove | null;
  movesCount: number;
  players: {
    w: RoomPlayer;
    b: RoomPlayer;
  };
  winner: Winner;
  reason: string | null;
  yourColor?: PieceColor;
}

export interface User {
  id: number;
  username: string;
  email?: string;
  games_played: number;
  wins: number;
  losses: number;
  draws: number;
  rating: number;
  win_rate?: number;
  created_at?: string;
}

export interface RecentGame {
  id: string;
  mode: GameMode;
  winner: Winner;
  result_reason: string | null;
  moves_count: number;
  created_at: string;
  finished_at: string | null;
  white_username: string | null;
  black_username: string | null;
  white_player_id: number | null;
  black_player_id: number | null;
}

export interface LeaderboardEntry {
  rank: number;
  id: number;
  username: string;
  games_played: number;
  wins: number;
  losses: number;
  draws: number;
  rating: number;
  win_rate: number;
}
