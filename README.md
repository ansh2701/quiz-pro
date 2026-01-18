# QuizPro - Real-Time Multiplayer Quiz Platform

A WebSocket-based multiplayer quiz game featuring the **"Sudden Death"** mechanic where rounds end early when a threshold percentage of players answer correctly.

## Features

- ⚡ **Sudden Death Mode** - Round ends when 50% of players answer correctly
- 🚀 **Real-time WebSockets** - Sub-100ms latency with Socket.io
- 📊 **Live Progress Tracking** - Success bar shows threshold progress
- 🏆 **Scoring System** - Base points + time bonus + "Closer" bonus
- 🔄 **Dynamic Disconnect Handling** - Threshold recalculates on player disconnect
- ⏱️ **Latency Grace Period** - 300ms buffer for fair play

## Tech Stack

- **Backend**: Node.js + Express + Socket.io
- **State Store**: Redis (in-memory for live game state)
- **Frontend**: Vite + React
- **Real-time**: WebSockets

## Prerequisites

- Node.js 18+
- Redis (local or Docker)

## Quick Start

### 1. Start Redis
```bash
# Using Docker
docker run -p 6379:6379 redis

# Or install locally and run
redis-server
```

### 2. Start Backend
```bash
cd server
npm install
npm run dev
```

### 3. Start Frontend
```bash
cd client
npm install
npm run dev
```

### 4. Play!
- Open http://localhost:5173
- Host: Click "Host a Game" → Share room code
- Players: Click "Join a Game" → Enter code

## Socket Events

### Host Actions
| Event | Payload | Description |
|-------|---------|-------------|
| `CREATE_ROOM` | `{ timeLimit, threshold }` | Create a new room |
| `START_GAME` | `{ roomId }` | Start the game |
| `NEXT_QUESTION` | `{ roomId }` | Advance to next question |
| `KICK_PLAYER` | `{ roomId, playerId }` | Remove a player |

### Player Actions
| Event | Payload | Description |
|-------|---------|-------------|
| `JOIN_ROOM` | `{ roomCode, nickname }` | Join a room |
| `SUBMIT_ANSWER` | `{ questionId, answerIndex, timestamp }` | Submit answer |

### Server Broadcasts
| Event | Payload | Description |
|-------|---------|-------------|
| `NEW_QUESTION` | `{ text, options, endTime }` | New question started |
| `ROUND_ENDED` | `{ reason, correctOption }` | Round ended |
| `LEADERBOARD_UPDATE` | `[{ player, score, rank }]` | Updated scores |

## Project Structure

```
quizpro/
├── server/
│   ├── index.js           # Entry point
│   ├── socket/handlers.js # Socket event handlers
│   ├── game/
│   │   ├── GameRoom.js    # Room state machine
│   │   ├── scoring.js     # Scoring algorithm
│   │   └── questions.js   # Sample questions
│   └── services/redis.js  # Redis client
└── client/
    └── src/
        ├── context/SocketContext.jsx
        ├── hooks/useGameSocket.js
        ├── pages/
        │   ├── Home.jsx
        │   ├── HostDashboard.jsx
        │   └── PlayerGame.jsx
        └── components/
            ├── Timer.jsx
            ├── SuccessBar.jsx
            ├── Leaderboard.jsx
            ├── AnswerOption.jsx
            └── QuestionCard.jsx
```

## License

MIT
