import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { v4 as uuidV4 } from 'uuid';
import cors from 'cors';

const app = express();
app.use(cors());
app.use(express.json());

const server = createServer(app);
const io = new Server(server, {
  cors: {
    // allow all
    origin: "*",
    methods: ["GET", "POST"]
    
  }
});

const port = process.env.PORT || 9090;

// Store active rooms and user counts
const rooms = new Map();
let onlineCount = 0;

app.get('/health', (req, res) => {
  res.json({ status: 'OK', onlineCount });
});

io.on('connection', (socket) => {
  console.log('User connected:', socket.id);
  onlineCount++;
  io.emit('onlineCount', onlineCount);

  socket.on('joinRoom', (data) => {
    const { peerId, videoOn } = data;
    let roomId = findAvailableRoom();
    
    if (!roomId) {
      roomId = uuidV4();
      rooms.set(roomId, []);
    }

    // Add user to room
    const roomUsers = rooms.get(roomId) || [];
    roomUsers.push({
      socketId: socket.id,
      peerId,
      videoOn
    });
    rooms.set(roomId, roomUsers);

    socket.join(roomId);
    socket.roomId = roomId;

    // Notify users in room
    if (roomUsers.length === 2) {
      const [user1, user2] = roomUsers;
      
      // Notify first user about second user
      io.to(user1.socketId).emit('userJoined', {
        socketId: user2.socketId,
        peerId: user2.peerId,
        videoOn: user2.videoOn
      });
      
      // Notify second user about first user
      io.to(user2.socketId).emit('userJoined', {
        socketId: user1.socketId,
        peerId: user1.peerId,
        videoOn: user1.videoOn
      });

      io.to(roomId).emit('roomReady', roomId);
    }

    socket.emit('roomAssigned', roomId);
  });

  socket.on('sendSignal', (data) => {
    socket.to(data.targetSocketId).emit('receiveSignal', {
      signal: data.signal,
      fromSocketId: socket.id
    });
  });

  socket.on('chatMessage', (data) => {
    socket.to(socket.roomId).emit('chatMessage', {
      message: data.message,
      fromSocketId: socket.id,
      timestamp: new Date().toISOString()
    });
  });

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
    onlineCount--;
    io.emit('onlineCount', onlineCount);

    if (socket.roomId) {
      const roomUsers = rooms.get(socket.roomId) || [];
      const remainingUsers = roomUsers.filter(user => user.socketId !== socket.id);
      
      if (remainingUsers.length > 0) {
        rooms.set(socket.roomId, remainingUsers);
        // Notify remaining user about disconnection
        socket.to(socket.roomId).emit('userDisconnected', { socketId: socket.id });
      } else {
        rooms.delete(socket.roomId);
      }
    }
  });
});

function findAvailableRoom() {
  for (const [roomId, users] of rooms.entries()) {
    if (users.length === 1) {
      return roomId;
    }
  }
  return null;
}

server.listen(port, '0.0.0.0', () => {  // Bind to all interfaces
  console.log(`Server running on port ${port} and accessible from network`);
});