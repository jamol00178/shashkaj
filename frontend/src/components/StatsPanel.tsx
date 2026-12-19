import React, { useEffect, useState } from 'react';
import { fetchLeaderboard, fetchMyStats } from '../api/client';
import type { LeaderboardEntry, RecentGame, User } from '../types/game';

interface StatsPanelProps {
  user: User | null;
  refreshTrigger: number;
}

export const StatsPanel: React.FC<StatsPanelProps> = ({
  user,
  refreshTrigger,
}) => {
  const [stats, setStats] = useState<User | null>(user);
  const [recentGames, setRecentGames] = useState<RecentGame[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [activeTab, setActiveTab] = useState<'my' | 'leaderboard'>('my');

  useEffect(() => {
    setStats(user);
  }, [user]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const lb = await fetchLeaderboard(10);
        if (!cancelled) setLeaderboard(lb.leaderboard);
      } catch {
        // Ignore leaderboard fetch errors when offline
      }

      if (user) {
        try {
          const res = await fetchMyStats();
          if (!cancelled) {
            setStats(res.stats);
            setRecentGames(res.recent_games);
          }
        } catch {
          // Ignore
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [user, refreshTrigger]);

  const winRate =
    stats && stats.games_played > 0
      ? ((stats.wins / stats.games_played) * 100).toFixed(1)
      : '0.0';

  return (
    <div className="card stats-card">
      <div className="stats-header">
        <h3>Statistika</h3>
        <div className="mini-tabs">
          <button
            type="button"
            className={`mini-tab ${activeTab === 'my' ? 'active' : ''}`}
            onClick={() => setActiveTab('my')}
          >
            Mening natijam
          </button>
          <button
            type="button"
            className={`mini-tab ${activeTab === 'leaderboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('leaderboard')}
          >
            Reyting
          </button>
        </div>
      </div>

      {activeTab === 'my' ? (
        stats ? (
          <>
            <div className="stats-grid">
              <div className="stat-box">
                <span className="stat-value">{stats.games_played}</span>
                <span className="stat-label">O‘yinlar</span>
              </div>
              <div className="stat-box stat-win">
                <span className="stat-value">{stats.wins}</span>
                <span className="stat-label">G‘alaba</span>
              </div>
              <div className="stat-box stat-loss">
                <span className="stat-value">{stats.losses}</span>
                <span className="stat-label">Mag‘lubiyat</span>
              </div>
              <div className="stat-box stat-draw">
                <span className="stat-value">{stats.draws}</span>
                <span className="stat-label">Durang</span>
              </div>
            </div>

            <div className="rating-row">
              <span>
                Reyting: <strong>{stats.rating}</strong>
              </span>
              <span>
                G‘alaba foizi: <strong>{winRate}%</strong>
              </span>
            </div>

            {recentGames.length > 0 && (
              <div className="recent-games">
                <h4>So‘nggi o‘yinlar</h4>
                <ul>
                  {recentGames.slice(0, 5).map((g) => {
                    const isWhite = g.white_player_id === stats.id;
                    const opponent = isWhite
                      ? g.black_username || (g.mode === 'bot' ? 'Bot' : 'Mehmon')
                      : g.white_username || (g.mode === 'bot' ? 'Bot' : 'Mehmon');

                    let outcomeLabel = 'Durang';
                    let outcomeClass = 'draw';
                    if (g.winner !== 'draw') {
                      const won =
                        (isWhite && g.winner === 'white') ||
                        (!isWhite && g.winner === 'black');
                      outcomeLabel = won ? 'G‘alaba' : 'Mag‘lubiyat';
                      outcomeClass = won ? 'win' : 'loss';
                    }

                    return (
                      <li key={g.id} className="recent-item">
                        <span className="recent-opp">vs {opponent}</span>
                        <span className={`badge badge-${outcomeClass}`}>
                          {outcomeLabel}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </>
        ) : (
          <p className="muted-text">
            Statistikani saqlash va ko‘rish uchun tizimga kiring.
          </p>
        )
      ) : (
        <div className="leaderboard-list">
          {leaderboard.length === 0 ? (
            <p className="muted-text">Hozircha o‘yinchilar yo‘q</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>O‘yinchi</th>
                  <th>Reyting</th>
                  <th>G‘alaba</th>
                </tr>
              </thead>
              <tbody>
                {leaderboard.map((entry) => (
                  <tr key={entry.id}>
                    <td>{entry.rank}</td>
                    <td>{entry.username}</td>
                    <td>{entry.rating}</td>
                    <td>{entry.wins}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
};
