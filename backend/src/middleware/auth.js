const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'rus_shashkasi_dev_secret';

function extractBearerToken(authHeader) {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') return null;
  return parts[1].trim() || null;
}

function authenticateToken(req, res, next) {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    return res.status(401).json({ error: 'Autentifikatsiya tokeni talab qilinadi' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = {
      id: decoded.id,
      username: decoded.username,
      email: decoded.email,
    };
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Token yaroqsiz yoki muddati tugagan' });
  }
}

function optionalAuth(req, res, next) {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    req.user = null;
    return next();
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = {
      id: decoded.id,
      username: decoded.username,
      email: decoded.email,
    };
  } catch {
    req.user = null;
  }
  return next();
}

function verifySocketToken(socket, next) {
  const authToken = socket.handshake.auth?.token;
  const headerToken = extractBearerToken(socket.handshake.headers?.authorization);
  const token = authToken || headerToken;

  if (!token) {
    // Mehmon (guest) sifatida o'ynashga ruxsat beriladi, lekin statistika yozilmaydi
    socket.user = null;
    return next();
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    socket.user = {
      id: decoded.id,
      username: decoded.username,
      email: decoded.email,
    };
    return next();
  } catch (err) {
    return next(new Error('Autentifikatsiya xatosi: token yaroqsiz'));
  }
}

module.exports = {
  JWT_SECRET,
  authenticateToken,
  optionalAuth,
  verifySocketToken,
};
