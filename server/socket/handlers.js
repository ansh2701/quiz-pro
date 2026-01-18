import { GameRoom, ROOM_STATUS, HOST_MODE, GAME_STATE } from '../game/GameRoom.js';
import { generateRoomCode } from '../utils/roomCode.js';
import {
    saveRoomState,
    getRoomState,
    savePlayerMapping,
    getPlayerMapping,
    deletePlayerMapping,
    saveRoomCode,
    getRoomIdByCode
} from '../services/redis.js';

// In-memory room storage (backed by Redis for persistence)
const rooms = new Map();

/**
 * Setup all socket event handlers
 */
export function setupSocketHandlers(io) {
    io.on('connection', (socket) => {
        console.log(`🔌 Client connected: ${socket.id}`);

        // ==================== HOST ACTIONS ====================

        /**
         * CREATE_ROOM - Host creates a new game room
         */
        socket.on('CREATE_ROOM', async ({ timeLimit = 15, threshold = 0.5, hostMode = 'player', nickname = null }) => {
            // Validate inputs
            const safeTimeLimit = Math.max(5, parseInt(timeLimit) || 15);
            const safeThreshold = Math.min(1, Math.max(0.1, parseFloat(threshold) || 0.5));
            console.log(`Creating room with timeLimit: ${safeTimeLimit}s, threshold: ${safeThreshold}`);

            try {
                const room = new GameRoom(socket.id, { timeLimit: safeTimeLimit, threshold: safeThreshold, hostMode });
                const roomCode = generateRoomCode();

                rooms.set(room.id, room);
                await saveRoomCode(roomCode, room.id);

                // If host is playing as a regular player, add them to the players list
                if (hostMode === HOST_MODE.PLAYER && nickname) {
                    room.addPlayer(socket.id, nickname);
                    await savePlayerMapping(socket.id, {
                        roomId: room.id,
                        roomCode,
                        isHost: true,
                        nickname: nickname
                    });
                }

                await saveRoomState(room.id, room.toJSON());

                socket.join(room.id);
                socket.roomId = room.id;
                socket.roomCode = roomCode;
                socket.isHost = true;

                socket.emit('ROOM_CREATED', {
                    roomId: room.id,
                    roomCode,
                    timeLimit,
                    threshold,
                    hostMode,
                    playerId: socket.id,
                    nickname: nickname
                });

                // Broadcast player list update (host is now in the list)
                if (hostMode === HOST_MODE.PLAYER && nickname) {
                    io.to(room.id).emit('PLAYER_LIST_UPDATE', {
                        players: room.getLeaderboard().map(p => ({
                            playerId: p.playerId,
                            nickname: p.nickname,
                            isHost: p.playerId === room.hostSocketId
                        }))
                    });
                }

                console.log(`🏠 Room created: ${roomCode} (${room.id}) - Mode: ${hostMode}${nickname ? ` - Host: ${nickname}` : ''}`);
            } catch (err) {
                socket.emit('ERROR', { message: 'Failed to create room', error: err.message });
            }
        });

        /**
         * START_GAME - Host starts the game
         */
        socket.on('START_GAME', async ({ roomId }) => {
            try {
                const room = rooms.get(roomId);
                if (!room) {
                    return socket.emit('ERROR', { message: 'Room not found' });
                }

                if (socket.id !== room.hostSocketId) {
                    return socket.emit('ERROR', { message: 'Only host can start the game' });
                }

                const result = room.startGame();
                if (!result.success) {
                    return socket.emit('ERROR', { message: result.error });
                }

                // Send first question
                sendNextQuestion(io, room);

                console.log(`🎮 Game started in room: ${roomId}`);
            } catch (err) {
                socket.emit('ERROR', { message: 'Failed to start game', error: err.message });
            }
        });

        /**
         * NEXT_QUESTION - Host manually advances to next question
         */
        socket.on('NEXT_QUESTION', async ({ roomId }) => {
            try {
                const room = rooms.get(roomId);
                if (!room) {
                    return socket.emit('ERROR', { message: 'Room not found' });
                }

                if (socket.id !== room.hostSocketId) {
                    return socket.emit('ERROR', { message: 'Only host can advance questions' });
                }

                sendNextQuestion(io, room);
            } catch (err) {
                socket.emit('ERROR', { message: 'Failed to advance question', error: err.message });
            }
        });

        /**
         * KICK_PLAYER - Host removes a player
         */
        socket.on('KICK_PLAYER', async ({ roomId, playerId }) => {
            try {
                const room = rooms.get(roomId);
                if (!room) {
                    return socket.emit('ERROR', { message: 'Room not found' });
                }

                if (socket.id !== room.hostSocketId) {
                    return socket.emit('ERROR', { message: 'Only host can kick players' });
                }

                // Find socket by playerId
                let targetSocketId = null;
                for (const [socketId, player] of room.players) {
                    if (player.playerId === playerId) {
                        targetSocketId = socketId;
                        break;
                    }
                }

                if (targetSocketId) {
                    const targetSocket = io.sockets.sockets.get(targetSocketId);
                    if (targetSocket) {
                        targetSocket.emit('KICKED', { message: 'You have been removed from the game' });
                        targetSocket.leave(roomId);
                    }
                    room.handleDisconnect(targetSocketId);

                    // Broadcast updated state
                    io.to(roomId).emit('GAME_STATE_UPDATE', {
                        status: room.status,
                        activePlayersCount: room.activePlayerCount,
                        players: room.getLeaderboard()
                    });
                }
            } catch (err) {
                socket.emit('ERROR', { message: 'Failed to kick player', error: err.message });
            }
        });

        /**
         * ADD_TIME - Host adds time to current round
         */
        socket.on('ADD_TIME', async ({ roomId, seconds = 5 }) => {
            try {
                const room = rooms.get(roomId);
                if (!room) return;

                if (socket.id !== room.hostSocketId) return;

                room.addTime(seconds);

                io.to(roomId).emit('TIME_ADDED', {
                    newEndTime: room.roundEndTime,
                    secondsAdded: seconds
                });
            } catch (err) {
                socket.emit('ERROR', { message: 'Failed to add time' });
            }
        });

        /**
         * PAUSE_GAME - Quizmaster pauses auto-transition
         */
        socket.on('PAUSE_GAME', async ({ roomId }) => {
            try {
                const room = rooms.get(roomId);
                if (!room) return socket.emit('ERROR', { message: 'Room not found' });

                if (socket.id !== room.hostSocketId) {
                    return socket.emit('ERROR', { message: 'Only host can pause' });
                }

                if (room.hostMode !== HOST_MODE.QUIZMASTER) {
                    return socket.emit('ERROR', { message: 'Only quizmaster can pause' });
                }

                room.pauseAutoTransition();
                io.to(roomId).emit('GAME_PAUSED');
                console.log(`⏸️ Game paused in room ${roomId}`);
            } catch (err) {
                socket.emit('ERROR', { message: 'Failed to pause game' });
            }
        });

        /**
         * RESUME_GAME - Quizmaster resumes auto-transition
         */
        socket.on('RESUME_GAME', async ({ roomId }) => {
            try {
                const room = rooms.get(roomId);
                if (!room) return socket.emit('ERROR', { message: 'Room not found' });

                if (socket.id !== room.hostSocketId) {
                    return socket.emit('ERROR', { message: 'Only host can resume' });
                }

                if (room.hostMode !== HOST_MODE.QUIZMASTER) {
                    return socket.emit('ERROR', { message: 'Only quizmaster can resume' });
                }

                room.resumeAutoTransition((result) => {
                    if (result.autoAdvance) {
                        sendNextQuestion(io, room);
                    }
                });

                io.to(roomId).emit('GAME_RESUMED');
                console.log(`▶️ Game resumed in room ${roomId}`);
            } catch (err) {
                socket.emit('ERROR', { message: 'Failed to resume game' });
            }
        });

        // ==================== PLAYER ACTIONS ====================

        /**
         * JOIN_ROOM - Player joins a room by code
         */
        socket.on('JOIN_ROOM', async ({ roomCode, nickname }) => {
            try {
                const roomId = await getRoomIdByCode(roomCode.toUpperCase());
                if (!roomId) {
                    return socket.emit('ERROR', { message: 'Room not found. Check the code and try again.' });
                }

                const room = rooms.get(roomId);
                if (!room) {
                    return socket.emit('ERROR', { message: 'Room no longer exists' });
                }

                if (room.status !== ROOM_STATUS.LOBBY) {
                    return socket.emit('ERROR', { message: 'Game already in progress' });
                }

                const player = room.addPlayer(socket.id, nickname);

                await savePlayerMapping(socket.id, {
                    roomId,
                    nickname,
                    playerId: player.playerId
                });

                socket.join(roomId);
                socket.roomId = roomId;
                socket.isHost = false;

                socket.emit('JOINED_ROOM', {
                    roomId,
                    playerId: player.playerId,
                    nickname,
                    hostMode: room.hostMode
                });

                // Broadcast updated player list to ALL room members (including players)
                const playerList = Array.from(room.players.entries()).map(([socketId, p]) => ({
                    playerId: p.playerId,
                    nickname: p.nickname,
                    isActive: p.isActive,
                    isHost: socketId === room.hostSocketId
                }));

                io.to(roomId).emit('PLAYER_LIST_UPDATE', {
                    players: playerList,
                    activePlayersCount: room.activePlayerCount
                });

                console.log(`👤 ${nickname} joined room ${roomCode}`);
            } catch (err) {
                socket.emit('ERROR', { message: 'Failed to join room', error: err.message });
            }
        });

        /**
         * SUBMIT_ANSWER - Player submits their answer
         */
        socket.on('SUBMIT_ANSWER', async ({ questionId, answerIndex, timestamp }) => {
            try {
                const roomId = socket.roomId;
                if (!roomId) {
                    return socket.emit('ERROR', { message: 'Not in a room' });
                }

                const room = rooms.get(roomId);
                if (!room) {
                    return socket.emit('ERROR', { message: 'Room not found' });
                }

                // Validate question ID matches current
                if (room.currentQuestion?.id !== questionId) {
                    return socket.emit('ERROR', { message: 'Invalid question' });
                }

                const result = room.submitAnswer(socket.id, answerIndex, timestamp);

                if (!result.success) {
                    return socket.emit('ERROR', { message: result.error });
                }

                // Confirm to player
                socket.emit('ANSWER_RECEIVED', {
                    isCorrect: result.isCorrect,
                    pointsEarned: result.isCorrect ? 'calculating...' : 0
                });

                // Broadcast progress to host
                io.to(room.hostSocketId).emit('ANSWER_PROGRESS', {
                    correctCount: result.currentCorrect,
                    totalActive: result.totalActive,
                    percentage: Math.round((result.currentCorrect / result.totalActive) * 100),
                    answeredCount: room.answersThisRound.size
                });

                // Broadcast to all players that someone answered
                socket.to(roomId).emit('PLAYER_ANSWERED', {
                    playerId: room.players.get(socket.id)?.playerId,
                    totalAnswered: room.answersThisRound.size
                });

                // Check if threshold met
                if (result.thresholdMet) {
                    room.startGracePeriod('THRESHOLD_MET', (roundResult) => {
                        broadcastRoundEnd(io, roomId, roundResult);
                    });
                }
                // Check impossible win
                else if (room.checkImpossibleWin()) {
                    room.startGracePeriod('IMPOSSIBLE_WIN', (roundResult) => {
                        broadcastRoundEnd(io, roomId, roundResult);
                    });
                }
                // Check if everyone answered
                else if (result.allAnswered) {
                    room.endRound('ALL_ANSWERED', (roundResult) => {
                        broadcastRoundEnd(io, roomId, roundResult);
                    });
                }
            } catch (err) {
                socket.emit('ERROR', { message: 'Failed to submit answer', error: err.message });
            }
        });

        // ==================== CONNECTION HANDLING ====================

        /**
         * Handle disconnect
         */
        socket.on('disconnect', async () => {
            try {
                const playerData = await getPlayerMapping(socket.id);

                if (playerData) {
                    const room = rooms.get(playerData.roomId);
                    if (room) {
                        const result = room.handleDisconnect(socket.id);

                        // Broadcast updated state
                        io.to(playerData.roomId).emit('GAME_STATE_UPDATE', {
                            status: room.status,
                            activePlayersCount: room.activePlayerCount,
                            players: room.getLeaderboard(),
                            playerLeft: playerData.nickname
                        });

                        // If threshold now met due to disconnect
                        if (result.thresholdMet && room.status === ROOM_STATUS.IN_PROGRESS) {
                            room.startGracePeriod('THRESHOLD_MET', (roundResult) => {
                                broadcastRoundEnd(io, playerData.roomId, roundResult);
                            });
                        }
                    }

                    await deletePlayerMapping(socket.id);
                }

                console.log(`🔌 Client disconnected: ${socket.id}`);
            } catch (err) {
                console.error('Disconnect error:', err);
            }
        });
    });
}

/**
 * Send next question to all players
 */
function sendNextQuestion(io, room) {
    if (!room) {
        console.log('⚠️ sendNextQuestion: room is null, skipping');
        return;
    }

    try {
        const result = room.nextQuestion((roundResult) => {
            broadcastRoundEnd(io, room.id, roundResult);
        });

        if (!result) {
            console.log('⚠️ sendNextQuestion: no result from nextQuestion');
            return;
        }

        if (result.gameEnded) {
            io.to(room.id).emit('GAME_ENDED', {
                leaderboard: room.getLeaderboard()
            });
            return;
        }

        if (result.success) {
            // Broadcast game status update FIRST
            io.to(room.id).emit('GAME_STATE_UPDATE', {
                status: room.status,
                activePlayersCount: room.activePlayerCount,
                players: room.getLeaderboard()
            });

            // Then send the question
            io.to(room.id).emit('NEW_QUESTION', result.question);
            console.log(`📝 Question ${result.question.questionNumber} sent, ends at ${new Date(result.question.endTime).toISOString()}`);
        }
    } catch (err) {
        console.error('❌ Error in sendNextQuestion:', err);
    }
}

/**
 * Broadcast round end to all players - includes reveal phase and auto-transition
 */
function broadcastRoundEnd(io, roomId, roundResult) {
    const room = rooms.get(roomId);
    if (!room) return;

    // Safely get roundResults or empty array
    const roundResults = roundResult.roundResults || [];

    // Broadcast REVEAL_PHASE with complete answer data
    io.to(roomId).emit('REVEAL_PHASE', {
        reason: roundResult.reason,
        correctOption: roundResult.correctOption,
        correctCount: roundResult.correctCount,
        totalActive: roundResult.totalActive,
        answerDistribution: roundResult.answerDistribution || [0, 0, 0, 0],
        roundResults: roundResults.map(r => ({
            playerId: r.playerId,
            nickname: r.nickname,
            answerIndex: r.answerIndex,
            isCorrect: r.isCorrect,
            pointsEarned: r.pointsEarned
        }))
    });

    // Send leaderboard update
    setTimeout(() => {
        const refreshedRoom = rooms.get(roomId);
        if (refreshedRoom) {
            io.to(roomId).emit('LEADERBOARD_UPDATE', refreshedRoom.getLeaderboard());
        }
    }, 500);

    // After reveal phase, trigger auto-transition
    setTimeout(() => {
        const refreshedRoom = rooms.get(roomId);
        if (!refreshedRoom) return;

        io.to(roomId).emit('AUTO_TRANSITION', {
            delay: refreshedRoom.autoTransitionDelay,
            nextQuestionIn: refreshedRoom.autoTransitionDelay / 1000
        });

        // Auto-advance to next question after transition delay (unless paused)
        if (!refreshedRoom.isPaused) {
            setTimeout(() => {
                const finalRoom = rooms.get(roomId);
                if (finalRoom && finalRoom.gameState === GAME_STATE.AUTO_TRANSITION && !finalRoom.isPaused) {
                    sendNextQuestion(io, finalRoom);
                }
            }, refreshedRoom.autoTransitionDelay);
        }
    }, room.revealPhaseDuration);
}

