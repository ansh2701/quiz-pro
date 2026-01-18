import { v4 as uuidv4 } from 'uuid';
import { calculateScore } from './scoring.js';
import { sampleQuestions } from './questions.js';

// Room states
export const ROOM_STATUS = {
    LOBBY: 'LOBBY',
    IN_PROGRESS: 'IN_PROGRESS',
    ROUND_ENDING: 'ROUND_ENDING', // Grace period
    ENDED: 'ENDED'
};

// Game states (sub-states within IN_PROGRESS)
export const GAME_STATE = {
    QUESTION_ACTIVE: 'QUESTION_ACTIVE',
    REVEAL_PHASE: 'REVEAL_PHASE',
    AUTO_TRANSITION: 'AUTO_TRANSITION'
};

// Host modes
export const HOST_MODE = {
    PLAYER: 'player',           // Host participates in the game
    QUIZMASTER: 'quizmaster'    // Host manages the game (spectator/admin)
};

/**
 * GameRoom class - manages the state and logic for a single quiz room
 */
export class GameRoom {
    constructor(hostSocketId, options = {}) {
        this.id = uuidv4();
        this.hostSocketId = hostSocketId;
        this.status = ROOM_STATUS.LOBBY;

        // Host mode configuration
        this.hostMode = options.hostMode || HOST_MODE.PLAYER;

        // Game settings
        this.timeLimit = options.timeLimit || 15; // seconds per question
        this.threshold = options.threshold || 0.5; // 50% by default
        this.gracePeriodMs = options.gracePeriodMs || 300; // 300ms grace period
        this.revealPhaseDuration = options.revealPhaseDuration || 4000; // 4 seconds to show results
        this.autoTransitionDelay = options.autoTransitionDelay || 2000; // 2 seconds countdown

        // Game state machine
        this.gameState = null; // QUESTION_ACTIVE | REVEAL_PHASE | AUTO_TRANSITION

        // Players: Map<socketId, { playerId, nickname, score, isActive }>
        this.players = new Map();

        // Question state
        this.questions = [...sampleQuestions];
        this.currentQuestionIndex = -1;
        this.currentQuestion = null;
        this.roundStartTime = null;
        this.roundEndTime = null;

        // Answer tracking for current round
        this.answersThisRound = new Map(); // socketId -> { answerIndex, timestamp, isCorrect }
        this.correctCount = 0;
        this.incorrectCount = 0;

        // Timer references
        this.roundTimer = null;
        this.gracePeriodTimer = null;
        this.revealPhaseTimer = null;
        this.autoTransitionTimer = null;

        // Pause state
        this.isPaused = false;
        this.pausedTimeRemaining = 0;
    }

    /**
     * Get active player count (connected and participating)
     * Excludes quizmaster host as they don't participate
     */
    get activePlayerCount() {
        let count = 0;
        for (const [socketId, player] of this.players) {
            if (player.isActive) {
                // Exclude quizmaster host from active player count
                if (this.hostMode === HOST_MODE.QUIZMASTER && socketId === this.hostSocketId) {
                    continue;
                }
                count++;
            }
        }
        return count;
    }

    /**
     * Add a player to the room
     */
    addPlayer(socketId, nickname) {
        const player = {
            playerId: uuidv4(),
            nickname,
            score: 0,
            isActive: true
        };
        this.players.set(socketId, player);
        return player;
    }

    /**
     * Remove a player from the room
     */
    removePlayer(socketId) {
        const player = this.players.get(socketId);
        if (player) {
            player.isActive = false;
            // Don't delete - keep for score history
        }
        return player;
    }

    /**
     * Handle player disconnect - mark inactive and recheck threshold
     */
    handleDisconnect(socketId) {
        const player = this.removePlayer(socketId);

        // If game is in progress, recheck threshold with new denominator
        if (this.status === ROOM_STATUS.IN_PROGRESS) {
            return this.checkThreshold();
        }

        return { thresholdMet: false, player };
    }

    /**
     * Update a question (quizmaster only, lobby only)
     */
    updateQuestion(questionIndex, updates) {
        if (this.status !== ROOM_STATUS.LOBBY) {
            return { success: false, error: 'Can only edit questions in lobby' };
        }

        if (questionIndex < 0 || questionIndex >= this.questions.length) {
            return { success: false, error: 'Invalid question index' };
        }

        const question = this.questions[questionIndex];

        if (updates.text) question.text = updates.text;
        if (updates.options) question.options = updates.options;
        if (updates.correctIndex !== undefined) question.correctIndex = updates.correctIndex;

        return { success: true, question };
    }

    /**
     * Start the game
     */
    startGame() {
        if (this.status !== ROOM_STATUS.LOBBY) {
            return { success: false, error: 'Game already started' };
        }

        if (this.activePlayerCount < 1) {
            return { success: false, error: 'Need at least 1 player' };
        }

        this.status = ROOM_STATUS.IN_PROGRESS;
        return { success: true };
    }

    /**
     * Move to next question
     */
    nextQuestion(onRoundEnd) {
        this.currentQuestionIndex++;

        if (this.currentQuestionIndex >= this.questions.length) {
            this.status = ROOM_STATUS.ENDED;
            return { success: false, gameEnded: true };
        }

        // Reset round state
        this.answersThisRound.clear();
        this.correctCount = 0;
        this.incorrectCount = 0;
        this.gameState = GAME_STATE.QUESTION_ACTIVE;

        this.currentQuestion = this.questions[this.currentQuestionIndex];
        this.roundStartTime = Date.now();
        this.roundEndTime = this.roundStartTime + (this.timeLimit * 1000);

        // Set round timer
        if (this.roundTimer) clearTimeout(this.roundTimer);
        this.roundTimer = setTimeout(() => {
            if (this.status === ROOM_STATUS.IN_PROGRESS && this.gameState === GAME_STATE.QUESTION_ACTIVE) {
                this.endRound('TIME_UP', onRoundEnd);
            }
        }, this.timeLimit * 1000);

        return {
            success: true,
            question: {
                id: this.currentQuestion.id,
                text: this.currentQuestion.text,
                options: this.currentQuestion.options,
                endTime: this.roundEndTime,
                questionNumber: this.currentQuestionIndex + 1,
                totalQuestions: this.questions.length
            }
        };
    }

    /**
     * Submit an answer
     */
    submitAnswer(socketId, answerIndex, clientTimestamp) {
        // Quizmaster cannot submit answers
        if (this.hostMode === HOST_MODE.QUIZMASTER && socketId === this.hostSocketId) {
            return { success: false, error: 'Quizmaster cannot submit answers' };
        }

        // Validate player
        const player = this.players.get(socketId);
        if (!player || !player.isActive) {
            return { success: false, error: 'Player not found or inactive' };
        }

        // Check if game is accepting answers
        if (this.status !== ROOM_STATUS.IN_PROGRESS || this.gameState !== GAME_STATE.QUESTION_ACTIVE) {
            return { success: false, error: 'Round not accepting answers' };
        }

        // Check if already answered
        if (this.answersThisRound.has(socketId)) {
            return { success: false, error: 'Already answered this round' };
        }

        // Calculate timing
        const serverTime = Date.now();
        const timeRemaining = Math.max(0, this.roundEndTime - serverTime);

        // Validate answer
        const isCorrect = answerIndex === this.currentQuestion.correctIndex;

        // Record answer
        this.answersThisRound.set(socketId, {
            answerIndex,
            timestamp: serverTime,
            isCorrect
        });

        if (isCorrect) {
            this.correctCount++;
        } else {
            this.incorrectCount++;
        }

        // Check threshold
        const thresholdResult = this.checkThreshold();

        // Check if everyone has answered
        const allAnswered = this.answersThisRound.size >= this.activePlayerCount;

        return {
            success: true,
            isCorrect,
            timeRemaining,
            thresholdMet: thresholdResult.thresholdMet,
            isThresholdTrigger: thresholdResult.triggerSocketId === socketId,
            currentCorrect: this.correctCount,
            totalActive: this.activePlayerCount,
            allAnswered
        };
    }

    /**
     * Check if threshold is met
     */
    checkThreshold() {
        const activeCount = this.activePlayerCount;
        if (activeCount === 0) return { thresholdMet: false };

        const currentPercentage = this.correctCount / activeCount;

        if (currentPercentage >= this.threshold) {
            return {
                thresholdMet: true,
                triggerSocketId: Array.from(this.answersThisRound.entries())
                    .filter(([_, a]) => a.isCorrect)
                    .slice(-1)[0]?.[0] // Last correct answer triggered it
            };
        }

        return { thresholdMet: false };
    }

    /**
     * Check for impossible win state
     */
    checkImpossibleWin() {
        const activeCount = this.activePlayerCount;
        const remainingPlayers = activeCount - this.answersThisRound.size;
        const maxPossibleCorrect = this.correctCount + remainingPlayers;

        // If even all remaining players answering correctly can't reach threshold
        return (maxPossibleCorrect / activeCount) < this.threshold;
    }

    /**
     * Start grace period before ending round
     */
    startGracePeriod(reason, onRoundEnd) {
        if (this.status !== ROOM_STATUS.IN_PROGRESS) return;

        this.status = ROOM_STATUS.ROUND_ENDING;

        // Clear main timer
        if (this.roundTimer) {
            clearTimeout(this.roundTimer);
            this.roundTimer = null;
        }

        // Grace period allows late submissions
        this.gracePeriodTimer = setTimeout(() => {
            if (this.status === ROOM_STATUS.ROUND_ENDING) {
                this.endRound(reason, onRoundEnd);
            }
        }, this.gracePeriodMs);
    }

    /**
     * End the current round - enters reveal phase
     */
    endRound(reason, callback) {
        // Prevent double calling
        if (this.gameState === GAME_STATE.REVEAL_PHASE) {
            console.log('⚠️ endRound called but already in REVEAL_PHASE, ignoring');
            return;
        }

        // Clear timers
        if (this.roundTimer) {
            clearTimeout(this.roundTimer);
            this.roundTimer = null;
        }
        if (this.gracePeriodTimer) {
            clearTimeout(this.gracePeriodTimer);
            this.gracePeriodTimer = null;
        }

        // Calculate scores
        const roundResults = [];
        const answerDistribution = [0, 0, 0, 0]; // Count for each option

        for (const [socketId, answer] of this.answersThisRound) {
            const player = this.players.get(socketId);
            if (!player) continue;

            answerDistribution[answer.answerIndex]++;

            const timeRemaining = this.roundEndTime - answer.timestamp;
            const isThresholdTrigger = reason === 'THRESHOLD_MET' &&
                this.checkThreshold().triggerSocketId === socketId;

            const points = calculateScore(answer.isCorrect, timeRemaining, isThresholdTrigger);
            player.score += points;

            roundResults.push({
                socketId,
                playerId: player.playerId,
                nickname: player.nickname,
                isCorrect: answer.isCorrect,
                answerIndex: answer.answerIndex,
                pointsEarned: points,
                totalScore: player.score
            });
        }

        // Players who didn't answer get 0 points
        for (const [socketId, player] of this.players) {
            if (player.isActive && !this.answersThisRound.has(socketId)) {
                // Skip quizmaster
                if (this.hostMode === HOST_MODE.QUIZMASTER && socketId === this.hostSocketId) {
                    continue;
                }

                roundResults.push({
                    socketId,
                    playerId: player.playerId,
                    nickname: player.nickname,
                    isCorrect: false,
                    answerIndex: null,
                    pointsEarned: 0,
                    totalScore: player.score
                });
            }
        }

        this.status = ROOM_STATUS.IN_PROGRESS; // Ready for next question

        const roundResult = {
            reason,
            correctOption: this.currentQuestion.correctIndex,
            correctCount: this.correctCount,
            totalActive: this.activePlayerCount,
            answerDistribution,
            roundResults
        };

        // Enter reveal phase
        this.enterRevealPhase(roundResult, callback);

        return roundResults;
    }

    /**
     * Enter reveal phase - show results before auto-transitioning
     */
    enterRevealPhase(roundResult, onPhaseComplete) {
        this.gameState = GAME_STATE.REVEAL_PHASE;

        // Start reveal phase timer
        if (this.revealPhaseTimer) clearTimeout(this.revealPhaseTimer);
        this.revealPhaseTimer = setTimeout(() => {
            this.enterAutoTransition(onPhaseComplete);
        }, this.revealPhaseDuration);

        // Callback to notify handlers to broadcast reveal data
        if (onPhaseComplete) {
            onPhaseComplete(roundResult);
        }
    }

    /**
     * Enter auto-transition state - countdown to next question
     */
    enterAutoTransition(onTransitionComplete) {
        this.gameState = GAME_STATE.AUTO_TRANSITION;

        // Start auto-transition timer (unless paused)
        if (!this.isPaused) {
            if (this.autoTransitionTimer) clearTimeout(this.autoTransitionTimer);
            this.autoTransitionTimer = setTimeout(() => {
                // Auto-advance to next question
                if (onTransitionComplete && typeof onTransitionComplete === 'function') {
                    onTransitionComplete({ autoAdvance: true });
                }
            }, this.autoTransitionDelay);
        }
    }

    /**
     * Pause auto-transition (quizmaster only)
     */
    pauseAutoTransition() {
        this.isPaused = true;
        if (this.autoTransitionTimer) {
            clearTimeout(this.autoTransitionTimer);
            this.autoTransitionTimer = null;
        }
        return { success: true };
    }

    /**
     * Resume auto-transition (quizmaster only)
     */
    resumeAutoTransition(onTransitionComplete) {
        this.isPaused = false;

        if (this.gameState === GAME_STATE.AUTO_TRANSITION) {
            if (this.autoTransitionTimer) clearTimeout(this.autoTransitionTimer);
            this.autoTransitionTimer = setTimeout(() => {
                if (onTransitionComplete && typeof onTransitionComplete === 'function') {
                    onTransitionComplete({ autoAdvance: true });
                }
            }, this.autoTransitionDelay);
        }

        return { success: true };
    }

    /**
     * Get leaderboard
     */
    getLeaderboard() {
        const leaderboard = [];

        for (const [socketId, player] of this.players) {
            leaderboard.push({
                socketId,
                playerId: player.playerId,
                nickname: player.nickname,
                score: player.score,
                isActive: player.isActive
            });
        }

        // Sort by score descending
        leaderboard.sort((a, b) => b.score - a.score);

        // Add ranks
        return leaderboard.map((player, index) => ({
            ...player,
            rank: index + 1
        }));
    }

    /**
     * Add time to current round
     */
    addTime(seconds) {
        if (this.status !== ROOM_STATUS.IN_PROGRESS) return false;

        this.roundEndTime += seconds * 1000;
        // Reschedule timer would need additional logic
        return true;
    }

    /**
     * Serialize room state for Redis
     */
    toJSON() {
        return {
            id: this.id,
            hostSocketId: this.hostSocketId,
            status: this.status,
            timeLimit: this.timeLimit,
            threshold: this.threshold,
            players: Array.from(this.players.entries()),
            currentQuestionIndex: this.currentQuestionIndex,
            roundStartTime: this.roundStartTime,
            roundEndTime: this.roundEndTime,
            answersThisRound: Array.from(this.answersThisRound.entries()),
            correctCount: this.correctCount,
            incorrectCount: this.incorrectCount
        };
    }

    /**
     * Restore room from JSON
     */
    static fromJSON(data) {
        const room = new GameRoom(data.hostSocketId, {
            timeLimit: data.timeLimit,
            threshold: data.threshold
        });
        room.id = data.id;
        room.status = data.status;
        room.players = new Map(data.players);
        room.currentQuestionIndex = data.currentQuestionIndex;
        room.roundStartTime = data.roundStartTime;
        room.roundEndTime = data.roundEndTime;
        room.answersThisRound = new Map(data.answersThisRound);
        room.correctCount = data.correctCount;
        room.incorrectCount = data.incorrectCount;
        return room;
    }
}
