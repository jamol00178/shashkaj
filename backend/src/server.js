require('dotenv').config();

const http = require('http');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');

const db = require('./config/db');
const { verifySocketToken } = require('./middleware/auth');
const authRoutes = require('./routes/auth');
const statsRoutes = require('./routes/stats');
const { initGameSocket } = require('./socket/gameSocket');

const PORT = Number(process.env.PORT || 5000);
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

const app = express();
const server = http.createServer(app);

const corsOptions = {
  origin: CLIENT_URL === '*' ? '*' : CLIENT_URL.split(',').map((u) => u.trim()),
  credentials: true,
};

app.use(cors(corsOptions));
app.use(express.json());

// Sog'liqni tekshirish endpointi
app.get('/api/health', async (req, res) => {
  try {
    await db.testConnection();
    return res.json({ status: 'ok', db: 'connected' });
  } catch (err) {
    return res.status(500).json({ status: 'error', db: 'disconnected' });
  }
});

// REST API yo'nalishlari
app.use('/api/auth', authRoutes);
app.use('/api/stats', statsRoutes);

// 404 ishlovchisi
app.use((req, res) => {
  res.status(404).json({ error: 'Yo‘nalish topilmadi' });
});

// Socket.io sozlamalari
const io = new Server(server, {
  cors: corsOptions,
});

io.use(verifySocketToken);
initGameSocket(io);

async function startServer() {
  try {
    await db.testConnection();
    console.log('PostgreSQL ma’lumotlar bazasiga ulanish muvaffaqiyatli.');
  } catch (err) {
    console.warn(
      'Ogohlantirish: PostgreSQL ulanmadi. DB sozlamalarini tekshiring:',
      err.message
    );
  }

  server.listen(PORT, () => {
    console.log(`Rus shashkasi serveri ${PORT}-portda ishga tushdi`);
  });
}

startServer();

module.exports = { app, server, io };
