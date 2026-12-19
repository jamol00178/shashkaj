const express = require('express');
const db = require('../config/db');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

function computeWinRate(wins, gamesPlayed) {
  if (!gamesPlayed) return 0;
  return Number(((wins / gamesPlayed) * 100).toFixed(1));
}

// GET /api/stats/me
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const userResult = await db.query(
      `SELECT id, username, games_played, wins, losses, draws, rating, created_at
       FROM users
       WHERE id = $1`,
      [req.user.id]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'Foydalanuvchi topilmadi' });
    }

    const stats = userResult.rows[0];
    const recentGamesResult = await db.query(
      `SELECT g.id, g.mode, g.winner, g.result_reason, g.moves_count, g.created_at, g.finished_at,
              w.username AS white_username,
              b.username AS black_username,
              g.white_player_id,
              g.black_player_id
       FROM games g
       LEFT JOIN users w ON w.id = g.white_player_id
       LEFT JOIN users b ON b.id = g.black_player_id
       WHERE g.white_player_id = $1 OR g.black_player_id = $1
       ORDER BY g.finished_at DESC NULLS LAST, g.created_at DESC
       LIMIT 20`,
      [req.user.id]
    );

    return res.json({
      stats: {
        ...stats,
        win_rate: computeWinRate(stats.wins, stats.games_played),
      },
      recent_games: recentGamesResult.rows,
    });
  } catch (err) {
    console.error('Stats/me xatosi:', err);
    return res.status(500).json({ error: 'Statistikani olishda xatolik yuz berdi' });
  }
});

// GET /api/stats/leaderboard
router.get('/leaderboard', async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const result = await db.query(
      `SELECT id, username, games_played, wins, losses, draws, rating
       FROM users
       ORDER BY rating DESC, wins DESC, games_played ASC
       LIMIT $1`,
      [limit]
    );

    const leaderboard = result.rows.map((row, index) => ({
      rank: index + 1,
      ...row,
      win_rate: computeWinRate(row.wins, row.games_played),
    }));

    return res.json({ leaderboard });
  } catch (err) {
    console.error('Leaderboard xatosi:', err);
    return res.status(500).json({ error: 'Reyting jadvalini olishda xatolik yuz berdi' });
  }
});

// GET /api/stats/user/:username
router.get('/user/:username', async (req, res) => {
  try {
    const username = String(req.params.username || '').trim();
    const result = await db.query(
      `SELECT id, username, games_played, wins, losses, draws, rating, created_at
       FROM users
       WHERE LOWER(username) = LOWER($1)
       LIMIT 1`,
      [username]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Foydalanuvchi topilmadi' });
    }

    const row = result.rows[0];
    return res.json({
      stats: {
        ...row,
        win_rate: computeWinRate(row.wins, row.games_played),
      },
    });
  } catch (err) {
    console.error('Stats/user xatosi:', err);
    return res.status(500).json({ error: 'Statistikani olishda xatolik yuz berdi' });
  }
});

/**
 * O'yin natijasini PostgreSQL bazasiga tranzaksiya ichida yozish.
 * @param {object} params
 * @param {string} params.gameId
 * @param {number|null} params.whiteUserId
 * @param {number|null} params.blackUserId
 * @param {'bot'|'matchmaking'|'friend'} params.mode
 * @param {'white'|'black'|'draw'} params.winner
 * @param {string} params.reason
 * @param {number} params.movesCount
 */
async function recordGameResult({
  gameId,
  whiteUserId,
  blackUserId,
  mode,
  winner,
  reason,
  movesCount,
}) {
  if (!whiteUserId && !blackUserId) {
    return;
  }

  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    await client.query(
      `INSERT INTO games (id, white_player_id, black_player_id, mode, winner, result_reason, moves_count, finished_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (id) DO NOTHING`,
      [gameId, whiteUserId || null, blackUserId || null, mode, winner, reason, movesCount]
    );

    const updatePlayer = async (userId, outcome) => {
      if (!userId) return;
      let winInc = 0;
      let lossInc = 0;
      let drawInc = 0;
      let ratingDelta = 0;

      if (outcome === 'win') {
        winInc = 1;
        ratingDelta = mode === 'bot' ? 10 : 20;
      } else if (outcome === 'loss') {
        lossInc = 1;
        ratingDelta = mode === 'bot' ? -5 : -15;
      } else {
        drawInc = 1;
        ratingDelta = 2;
      }

      await client.query(
        `UPDATE users
         SET games_played = games_played + 1,
             wins = wins + $1,
             losses = losses + $2,
             draws = draws + $3,
             rating = GREATEST(100, rating + $4),
             updated_at = NOW()
         WHERE id = $5`,
        [winInc, lossInc, drawInc, ratingDelta, userId]
      );
    };

    if (winner === 'draw') {
      await updatePlayer(whiteUserId, 'draw');
      await updatePlayer(blackUserId, 'draw');
    } else if (winner === 'white') {
      await updatePlayer(whiteUserId, 'win');
      await updatePlayer(blackUserId, 'loss');
    } else if (winner === 'black') {
      await updatePlayer(whiteUserId, 'loss');
      await updatePlayer(blackUserId, 'win');
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('O‘yin natijasini saqlashda xatolik:', err);
  } finally {
    client.release();
  }
}

module.exports = router;
module.exports.recordGameResult = recordGameResult;
