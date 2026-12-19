const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const { JWT_SECRET, authenticateToken } = require('../middleware/auth');

const router = express.Router();
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

function signUserToken(user) {
  return jwt.sign(
    {
      id: user.id,
      username: user.username,
      email: user.email,
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

function formatUserResponse(row) {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    games_played: row.games_played,
    wins: row.wins,
    losses: row.losses,
    draws: row.draws,
    rating: row.rating,
    created_at: row.created_at,
  };
}

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const username = String(req.body?.username || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!username || username.length < 3 || username.length > 32) {
      return res.status(400).json({
        error: 'Foydalanuvchi nomi 3 dan 32 belgigacha bo‘lishi kerak',
      });
    }

    if (!/^[a-zA-Z0-9_.-]+$/.test(username)) {
      return res.status(400).json({
        error: 'Foydalanuvchi nomida faqat harf, raqam va _ . - ishlatilishi mumkin',
      });
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Yaroqli email kiriting' });
    }

    if (password.length < 6) {
      return res.status(400).json({
        error: 'Parol kamida 6 ta belgidan iborat bo‘lishi kerak',
      });
    }

    const existing = await db.query(
      'SELECT id FROM users WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2)',
      [username, email]
    );

    if (existing.rows.length > 0) {
      return res.status(409).json({
        error: 'Bu foydalanuvchi nomi yoki email allaqachon ro‘yxatdan o‘tgan',
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const inserted = await db.query(
      `INSERT INTO users (username, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, username, email, games_played, wins, losses, draws, rating, created_at`,
      [username, email, passwordHash]
    );

    const user = formatUserResponse(inserted.rows[0]);
    const token = signUserToken(user);

    return res.status(201).json({ token, user });
  } catch (err) {
    console.error('Register xatosi:', err);
    return res.status(500).json({ error: 'Server xatosi yuz berdi' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const identifier = String(
      req.body?.identifier || req.body?.email || req.body?.username || ''
    ).trim();
    const password = String(req.body?.password || '');

    if (!identifier || !password) {
      return res.status(400).json({
        error: 'Email/foydalanuvchi nomi va parol kiritilishi shart',
      });
    }

    const result = await db.query(
      `SELECT id, username, email, password_hash, games_played, wins, losses, draws, rating, created_at
       FROM users
       WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($1)
       LIMIT 1`,
      [identifier]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Login yoki parol noto‘g‘ri' });
    }

    const row = result.rows[0];
    const isMatch = await bcrypt.compare(password, row.password_hash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Login yoki parol noto‘g‘ri' });
    }

    const user = formatUserResponse(row);
    const token = signUserToken(user);

    return res.json({ token, user });
  } catch (err) {
    console.error('Login xatosi:', err);
    return res.status(500).json({ error: 'Server xatosi yuz berdi' });
  }
});

// GET /api/auth/me
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, username, email, games_played, wins, losses, draws, rating, created_at
       FROM users
       WHERE id = $1`,
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Foydalanuvchi topilmadi' });
    }

    return res.json({ user: formatUserResponse(result.rows[0]) });
  } catch (err) {
    console.error('Auth/me xatosi:', err);
    return res.status(500).json({ error: 'Server xatosi yuz berdi' });
  }
});

module.exports = router;
