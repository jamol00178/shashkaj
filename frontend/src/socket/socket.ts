import { io, Socket } from 'socket.io-client';
import { getStoredToken } from '../api/client';

const SOCKET_URL = (
  import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000'
).replace(/\/$/, '');

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    const token = getStoredToken();
    socketInstance = io(SOCKET_URL, {
      autoConnect: false,
      transports: ['websocket', 'polling'],
      auth: token ? { token } : {},
    });
  }
  return socketInstance;
}

export function reconnectSocketWithToken(): Socket {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
  const socket = getSocket();
  socket.connect();
  return socket;
}

export function disconnectSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
