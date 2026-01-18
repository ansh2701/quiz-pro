import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { io } from 'socket.io-client';

const SocketContext = createContext(null);

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001';

export function SocketProvider({ children }) {
    const [socket, setSocket] = useState(null);
    const [isConnected, setIsConnected] = useState(false);

    // Room state - shared across all components
    const [roomId, setRoomId] = useState(null);
    const [roomCode, setRoomCode] = useState(null);
    const [isHost, setIsHost] = useState(false);
    const [playerId, setPlayerId] = useState(null);
    const [hostMode, setHostMode] = useState('player'); // 'player' | 'quizmaster'

    // Game state
    const [gameStatus, setGameStatus] = useState('LOBBY');
    const [gameState, setGameState] = useState(null); // 'QUESTION_ACTIVE' | 'REVEAL_PHASE' | 'AUTO_TRANSITION'
    const [players, setPlayers] = useState([]);
    const [activePlayersCount, setActivePlayersCount] = useState(0);

    // Question state
    const [currentQuestion, setCurrentQuestion] = useState(null);
    const [roundEndTime, setRoundEndTime] = useState(null);
    const [hasAnswered, setHasAnswered] = useState(false);
    const [answerResult, setAnswerResult] = useState(null);

    // Progress tracking
    const [answerProgress, setAnswerProgress] = useState({ correctCount: 0, totalActive: 0, percentage: 0 });

    // Leaderboard
    const [leaderboard, setLeaderboard] = useState([]);

    // Round end state
    const [roundResult, setRoundResult] = useState(null);

    // Reveal phase data
    const [revealData, setRevealData] = useState(null);
    const [autoTransitionCountdown, setAutoTransitionCountdown] = useState(null);

    // Error state
    const [error, setError] = useState(null);

    useEffect(() => {
        const socketInstance = io(SOCKET_URL, {
            autoConnect: true,
            reconnection: true,
            reconnectionAttempts: 5,
            reconnectionDelay: 1000
        });

        socketInstance.on('connect', () => {
            console.log('🔌 Connected to server');
            setIsConnected(true);
        });

        socketInstance.on('disconnect', () => {
            console.log('🔌 Disconnected from server');
            setIsConnected(false);
        });

        socketInstance.on('connect_error', (err) => {
            console.error('Connection error:', err.message);
        });

        // Room events
        socketInstance.on('ROOM_CREATED', ({ roomId, roomCode, hostMode, playerId, nickname }) => {
            console.log('Room created:', roomCode, roomId, 'Mode:', hostMode);
            setRoomId(roomId);
            setRoomCode(roomCode);
            setIsHost(true);
            setHostMode(hostMode);
            if (playerId) setPlayerId(playerId);
            setError(null);
        });

        socketInstance.on('JOINED_ROOM', ({ roomId, playerId, hostMode }) => {
            console.log('Joined room:', roomId);
            setRoomId(roomId);
            setPlayerId(playerId);
            setIsHost(false);
            setHostMode(hostMode || 'player');
            setError(null);
        });

        // Player list updates (real-time lobby)
        socketInstance.on('PLAYER_LIST_UPDATE', ({ players, activePlayersCount }) => {
            console.log('Player list update:', { playersCount: players?.length, activePlayersCount });
            if (players) setPlayers(players);
            if (typeof activePlayersCount === 'number') setActivePlayersCount(activePlayersCount);
        });

        socketInstance.on('GAME_STATE_UPDATE', ({ status, activePlayersCount, players }) => {
            console.log('Game state update:', { status, activePlayersCount, playersCount: players?.length });
            if (status) setGameStatus(status);
            if (typeof activePlayersCount === 'number') setActivePlayersCount(activePlayersCount);
            if (players) setPlayers(players);
        });

        // Question events
        socketInstance.on('NEW_QUESTION', (question) => {
            console.log('New question received:', question.questionNumber);

            // 1. Set specific question data first (won't render yet as state is not active)
            setCurrentQuestion(question);
            setRoundEndTime(question.endTime);
            setHasAnswered(false);
            setAnswerResult(null);
            setAnswerProgress({ correctCount: 0, totalActive: activePlayersCount, percentage: 0 });
            setAutoTransitionCountdown(null);

            // 2. Set state to QUESTION_ACTIVE - this switches the view
            setGameState('QUESTION_ACTIVE');

            // 3. Clear old reveal data (now safe as view has switched)
            setRevealData(null);
            setRoundResult(null);
        });

        socketInstance.on('ANSWER_RECEIVED', (result) => {
            setHasAnswered(true);
            setAnswerResult(result);
        });

        socketInstance.on('ANSWER_PROGRESS', (progress) => {
            setAnswerProgress(progress);
        });

        socketInstance.on('PLAYER_ANSWERED', ({ totalAnswered }) => {
            setAnswerProgress(prev => ({ ...prev, answeredCount: totalAnswered }));
        });

        // Round end events - now REVEAL_PHASE instead of ROUND_ENDED
        socketInstance.on('REVEAL_PHASE', (data) => {
            console.log('Reveal phase:', data.reason);
            // Ignore phantom events with no reason
            if (!data || !data.reason) {
                console.warn('⚠️ Ignored malformed REVEAL_PHASE event', data);
                return;
            }
            setRevealData(data);
            setRoundResult(data); // Keep for backwards compatibility
            // Don't clear currentQuestion - we need it for the reveal UI
            setGameState('REVEAL_PHASE');
        });

        // Auto-transition countdown
        socketInstance.on('AUTO_TRANSITION', ({ delay, nextQuestionIn }) => {
            console.log('Auto transition in:', nextQuestionIn, 'seconds');
            setGameState('AUTO_TRANSITION');
            setAutoTransitionCountdown(nextQuestionIn);
        });

        // Pause/Resume events
        socketInstance.on('GAME_PAUSED', () => {
            console.log('Game paused');
            setAutoTransitionCountdown(null);
        });

        socketInstance.on('GAME_RESUMED', () => {
            console.log('Game resumed');
        });

        socketInstance.on('TIME_ADDED', ({ newEndTime }) => {
            setRoundEndTime(newEndTime);
        });

        // Leaderboard events
        socketInstance.on('LEADERBOARD_UPDATE', (lb) => {
            setLeaderboard(lb);
        });

        // Game end
        socketInstance.on('GAME_ENDED', ({ leaderboard }) => {
            setGameStatus('ENDED');
            setLeaderboard(leaderboard);
        });

        // Error handling
        socketInstance.on('ERROR', ({ message }) => {
            console.error('Socket error:', message);
            setError(message);
        });

        socketInstance.on('KICKED', ({ message }) => {
            setError(message);
            setRoomId(null);
        });

        setSocket(socketInstance);

        return () => {
            socketInstance.disconnect();
        };
    }, []);

    // Action creators
    const createRoom = useCallback((options = {}) => {
        if (socket) {
            console.log('Creating room with options:', options);
            socket.emit('CREATE_ROOM', {
                timeLimit: options.timeLimit || 15,
                threshold: options.threshold || 0.5,
                hostMode: options.hostMode || 'player',
                nickname: options.nickname || null
            });
        }
    }, [socket]);

    const joinRoom = useCallback((roomCodeInput, nickname) => {
        if (socket) {
            console.log('Joining room:', roomCodeInput);
            socket.emit('JOIN_ROOM', { roomCode: roomCodeInput, nickname });
        }
    }, [socket]);

    const startGame = useCallback(() => {
        if (socket && roomId) {
            console.log('Starting game for room:', roomId);
            socket.emit('START_GAME', { roomId });
        } else {
            console.error('Cannot start game: socket or roomId missing', { socket: !!socket, roomId });
        }
    }, [socket, roomId]);

    const nextQuestion = useCallback(() => {
        if (socket && roomId) {
            socket.emit('NEXT_QUESTION', { roomId });
        }
    }, [socket, roomId]);

    const submitAnswer = useCallback((answerIndex) => {
        if (socket && currentQuestion && !hasAnswered) {
            socket.emit('SUBMIT_ANSWER', {
                questionId: currentQuestion.id,
                answerIndex,
                timestamp: Date.now()
            });
        }
    }, [socket, currentQuestion, hasAnswered]);

    const addTime = useCallback((seconds = 5) => {
        if (socket && roomId) {
            socket.emit('ADD_TIME', { roomId, seconds });
        }
    }, [socket, roomId]);

    const kickPlayer = useCallback((targetPlayerId) => {
        if (socket && roomId) {
            socket.emit('KICK_PLAYER', { roomId, playerId: targetPlayerId });
        }
    }, [socket, roomId]);

    const pauseGame = useCallback(() => {
        if (socket && roomId) {
            socket.emit('PAUSE_GAME', { roomId });
        }
    }, [socket, roomId]);

    const resumeGame = useCallback(() => {
        if (socket && roomId) {
            socket.emit('RESUME_GAME', { roomId });
        }
    }, [socket, roomId]);

    const value = {
        socket,
        isConnected,
        roomId,
        roomCode,
        isHost,
        playerId,
        hostMode,
        gameStatus,
        gameState,
        players,
        activePlayersCount,
        currentQuestion,
        roundEndTime,
        hasAnswered,
        answerResult,
        answerProgress,
        leaderboard,
        roundResult,
        revealData,
        autoTransitionCountdown,
        error,
        // Actions
        createRoom,
        joinRoom,
        startGame,
        nextQuestion,
        submitAnswer,
        addTime,
        kickPlayer,
        pauseGame,
        resumeGame
    };

    return (
        <SocketContext.Provider value={value}>
            {children}
        </SocketContext.Provider>
    );
}

export function useSocket() {
    const context = useContext(SocketContext);
    if (!context) {
        throw new Error('useSocket must be used within a SocketProvider');
    }
    return context;
}
