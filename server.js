// server.js
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const http = require('http');
const WebSocket = require('ws');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = process.env.PORT || 4000;

// In-memory store
const rooms = {}; // { roomId: { players: [], phase, clues, votes, current_word, round_number, owner_id, code, winner } }
wss.on('connection', (ws, req) => {
  const urlParts = req.url.split('/');
  const roomId = urlParts[urlParts.length - 2];
  const playerId = urlParts[urlParts.length - 1];

  ws.roomId = roomId;
  ws.playerId = playerId;

  console.log(`🔌 ${playerId} connected to room ${roomId}`);

  if (!rooms[roomId]) {
    rooms[roomId] = {
      players: [],
      phase: 'waiting',
      round_number: 0,
      clues: {},
      votes: {},
      owner_id: playerId,
      code: roomId,
    };
  }

  const existing = rooms[roomId].players.find(p => p.id === playerId);
  if (!existing) {
    rooms[roomId].players.push({
      id: playerId,
      username: `Player ${playerId.slice(0, 4)}`,
      is_alive: true,
      is_ai: false,
      room.players.push({
  id: 'ai_' + Date.now(),
  username: 'AI Bot',
  is_ai: true,
  is_alive: true,
  role: 'normal',
  word: room.current_word,
  clue: generateRandomClue(room.current_word)
});
    });
  }

  broadcastToRoom(roomId, {
    type: 'player_joined',
    room_state: rooms[roomId],
  });

  ws.on('close', () => {
    console.log(`❌ ${playerId} disconnected`);
  });
});
app.post('/api/rooms/:id/start', (req, res) => {
  const roomId = req.params.id;
  const room = rooms[roomId];
  if (!room) return res.status(404).json({ error: 'Room not found' });

  room.phase = 'clue_submission';
  room.round_number = 1;
  room.current_word = getRandomWord();
  room.votes = {};
  room.clues = {};

  assignRoles(room);

  broadcastToRoom(roomId, {
    type: 'game_started',
    room_state: room,
  });

  res.json({ success: true });
});

app.post('/api/rooms/:id/clue', (req, res) => {
  const { room_id, player_id, clue } = req.body;
  const room = rooms[room_id];
  if (!room || room.phase !== 'clue_submission') return res.status(400).json({ error: 'Invalid phase' });

  const player = room.players.find(p => p.id === player_id);
  if (!player) return res.status(404).json({ error: 'Player not found' });

  player.clue = clue;

  broadcastToRoom(room_id, {
    type: 'clue_submitted',
    clues_submitted: room.players.filter(p => p.clue).length,
    total_players: room.players.length,
    room_state: room,
  });

  res.json({ success: true });
});

app.post('/api/rooms/:id/vote', (req, res) => {
  const { room_id, voter_id, voted_player_id } = req.body;
  const room = rooms[room_id];
  if (!room || room.phase !== 'voting') return res.status(400).json({ error: 'Invalid phase' });

  room.votes[voter_id] = voted_player_id;

  broadcastToRoom(room_id, {
    type: 'vote_submitted',
    votes_cast: Object.keys(room.votes).length,
    total_voters: room.players.filter(p => p.is_alive).length - 1,
    room_state: room,
  });

  res.json({ success: true });

  // Trigger results when all votes are in
  if (Object.keys(room.votes).length >= room.players.filter(p => p.is_alive).length - 1) {
    tallyVotes(room);
  }
});
function getRandomWord() {
  const words = ['banana', 'giraffe', 'spaceship', 'piano', 'volcano', 'umbrella'];
  return words[Math.floor(Math.random() * words.length)];
}

function getFakeWord(realWord) {
  const fakeWords = {
    banana: 'apple',
    giraffe: 'zebra',
    spaceship: 'submarine',
    piano: 'guitar',
    volcano: 'mountain',
    umbrella: 'hat'
  };
  return fakeWords[realWord] || 'unknown';
}

function assignRoles(room) {
  const players = [...room.players];
  const total = players.length;

  // Shuffle players
  for (let i = players.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [players[i], players[j]] = [players[j], players[i]];
  }

  // Assign roles
  players.forEach((p, index) => {
    if (index === 0) {
      p.role = 'imposter';
      p.word = getFakeWord(room.current_word);
    } else if (index === 1) {
      p.role = 'fibber';
      p.word = room.current_word;
    } else if (index === 2) {
      p.role = 'peacekeeper';
      p.word = room.current_word;
    } else {
      p.role = 'normal';
      p.word = room.current_word;
    }
    p.clue = null;
    p.is_alive = true;
  });

  room.players = players;
}
function tallyVotes(room) {
  const voteCounts = {};
  Object.values(room.votes).forEach((votedId) => {
    voteCounts[votedId] = (voteCounts[votedId] || 0) + 1;
  });

  const maxVotes = Math.max(...Object.values(voteCounts));
  const eliminated = Object.keys(voteCounts).find(id => voteCounts[id] === maxVotes);

  const eliminatedPlayer = room.players.find(p => p.id === eliminated);
  if (eliminatedPlayer) eliminatedPlayer.is_alive = false;

  room.phase = 'results';
  room.winner = determineWinner(room, eliminatedPlayer);

  broadcastToRoom(room.code, {
    type: 'voting_results',
    room_state: room,
  });
}

function determineWinner(room, eliminatedPlayer) {
  if (!eliminatedPlayer) return 'no one';

  if (eliminatedPlayer.role === 'fibber') return 'fibber';
  if (eliminatedPlayer.role === 'imposter') return 'villagers';
  return 'imposter';
}
app.post('/api/rooms/:id/restart', (req, res) => {
  const roomId = req.params.id;
  const room = rooms[roomId];
  if (!room) return res.status(404).json({ error: 'Room not found' });

  room.phase = 'waiting';
  room.round_number = 0;
  room.votes = {};
  room.clues = {};
  room.winner = null;

  room.players.forEach(p => {
    p.clue = null;
    p.is_alive = true;
    p.role = null;
    p.word = null;
  });

  broadcastToRoom(roomId, {
    type: 'game_ended',
    room_state: room,
  });

  res.json({ success: true });
});
server.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});