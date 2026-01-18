import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useGameSocket } from '../hooks/useGameSocket';
import { Timer } from '../components/Timer';
import { SuccessBar } from '../components/SuccessBar';
import { Leaderboard } from '../components/Leaderboard';
import './HostDashboard.css';

export function HostDashboard() {
    const { roomCode } = useParams();
    const navigate = useNavigate();
    const {
        isConnected,
        gameStatus,
        gameState,
        hostMode,
        players,
        activePlayersCount,
        currentQuestion,
        roundEndTime,
        answerProgress,
        leaderboard,
        roundResult,
        revealData,
        autoTransitionCountdown,
        startGame,
        nextQuestion,
        addTime,
        kickPlayer,
        pauseGame,
        resumeGame
    } = useGameSocket();

    const [isPaused, setIsPaused] = useState(false);
    const [countdown, setCountdown] = useState(null);

    // Handle auto-transition countdown
    useEffect(() => {
        if (autoTransitionCountdown) {
            setCountdown(autoTransitionCountdown);
            const interval = setInterval(() => {
                setCountdown(prev => {
                    if (prev <= 0) {
                        clearInterval(interval);
                        return 0;
                    }
                    return prev - 1;
                });
            }, 1000);
            return () => clearInterval(interval);
        }
    }, [autoTransitionCountdown]);

    // Reset countdown on new question
    useEffect(() => {
        if (currentQuestion && gameState === 'QUESTION_ACTIVE') {
            setCountdown(null);
            setIsPaused(false);
        }
    }, [currentQuestion, gameState]);

    const handlePause = () => {
        pauseGame();
        setIsPaused(true);
    };

    const handleResume = () => {
        resumeGame();
        setIsPaused(false);
    };

    // Use URL roomCode if socket roomCode not set yet
    const displayCode = roomCode;
    const isQuizmaster = hostMode === 'quizmaster';

    if (!isConnected) {
        return (
            <div className="host-dashboard host-dashboard--loading">
                <p>Connecting to server...</p>
            </div>
        );
    }

    return (
        <div className="host-dashboard">
            <header className="host-dashboard__header">
                <div className="host-dashboard__room-info">
                    <span className="host-dashboard__label">Room Code</span>
                    <span className="host-dashboard__code">{displayCode}</span>
                </div>
                <div className="host-dashboard__status">
                    {isQuizmaster && (
                        <span className="host-dashboard__mode-badge">🎓 Quizmaster</span>
                    )}
                    <span className="host-dashboard__players-count">
                        👥 {activePlayersCount} {activePlayersCount === 1 ? 'player' : 'players'}
                    </span>
                </div>
            </header>

            <main className="host-dashboard__main">
                {/* Lobby State */}
                {gameStatus === 'LOBBY' && (
                    <div className="host-dashboard__lobby">
                        <div className="host-dashboard__waiting">
                            <div className="host-dashboard__waiting-icon">⏳</div>
                            <h2>Waiting for Players</h2>
                            <p>Share the room code with your players</p>

                            <div className="host-dashboard__code-display">
                                {displayCode?.split('').map((char, i) => (
                                    <span key={i} className="host-dashboard__code-char">{char}</span>
                                ))}
                            </div>
                        </div>

                        {players.length > 0 && (
                            <div className="host-dashboard__players-list">
                                <h3>Players Joined</h3>
                                <div className="host-dashboard__players-grid">
                                    {players.map(player => (
                                        <div key={player.playerId} className="host-dashboard__player-card">
                                            <div className="host-dashboard__player-avatar">
                                                {player.nickname.charAt(0).toUpperCase()}
                                            </div>
                                            <span className="host-dashboard__player-name">{player.nickname}</span>
                                            {player.isHost && <span className="host-dashboard__host-badge">👑</span>}
                                            <button
                                                className="host-dashboard__kick-btn"
                                                onClick={() => kickPlayer(player.playerId)}
                                                title="Remove player"
                                            >
                                                ✕
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        <button
                            className="host-dashboard__start-btn"
                            onClick={startGame}
                            disabled={activePlayersCount < 1}
                        >
                            🎮 Start Game
                        </button>
                    </div>
                )}

                {/* In Progress State - Question Active */}
                {gameStatus === 'IN_PROGRESS' && gameState === 'QUESTION_ACTIVE' && currentQuestion && (
                    <div className="host-dashboard__game">
                        <div className="host-dashboard__timer-section">
                            <Timer endTime={roundEndTime} />
                        </div>

                        <div className="host-dashboard__question-section">
                            <div className="host-dashboard__question-header">
                                <span>Question {currentQuestion.questionNumber} of {currentQuestion.totalQuestions}</span>
                            </div>
                            <h2 className="host-dashboard__question-text">{currentQuestion.text}</h2>
                            <div className="host-dashboard__options">
                                {currentQuestion.options.map((opt, i) => (
                                    <div key={i} className="host-dashboard__option">
                                        <span className="host-dashboard__option-letter">
                                            {['A', 'B', 'C', 'D'][i]}
                                        </span>
                                        {opt}
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="host-dashboard__progress-section">
                            <SuccessBar
                                correctCount={answerProgress.correctCount}
                                totalActive={answerProgress.totalActive || activePlayersCount}
                                threshold={0.5}
                            />
                            <div className="host-dashboard__answered">
                                {answerProgress.answeredCount || 0} / {activePlayersCount} answered
                            </div>
                        </div>

                        <div className="host-dashboard__controls">
                            <button className="host-dashboard__control-btn" onClick={() => addTime(5)}>
                                ⏱️ +5s
                            </button>
                            <button className="host-dashboard__control-btn" onClick={nextQuestion}>
                                ⏭️ Skip
                            </button>
                        </div>
                    </div>
                )}

                {/* Reveal Phase State */}
                {gameStatus === 'IN_PROGRESS' && (gameState === 'REVEAL_PHASE' || revealData) && revealData && (
                    <div className="host-dashboard__reveal">
                        <div className="host-dashboard__result-header">
                            <span className="host-dashboard__result-reason">
                                {revealData.reason === 'THRESHOLD_MET' && '⚡ Sudden Death!'}
                                {revealData.reason === 'TIME_UP' && '⏱️ Time Up!'}
                                {revealData.reason === 'ALL_ANSWERED' && '✅ All Answered!'}
                            </span>
                        </div>

                        <h3>Answer Distribution</h3>
                        <div className="host-dashboard__distribution">
                            {['A', 'B', 'C', 'D'].map((letter, index) => {
                                const count = revealData.answerDistribution?.[index] || 0;
                                const total = revealData.totalActive || 1;
                                const percentage = Math.round((count / total) * 100);
                                const isCorrect = index === revealData.correctOption;

                                return (
                                    <div
                                        key={index}
                                        className={`host-dashboard__dist-bar ${isCorrect ? 'host-dashboard__dist-bar--correct' : ''}`}
                                    >
                                        <span className="host-dashboard__dist-letter">{letter}</span>
                                        {isCorrect && <span className="host-dashboard__correct-mark">✓</span>}
                                        <div className="host-dashboard__dist-track">
                                            <div
                                                className="host-dashboard__dist-fill"
                                                style={{ width: `${percentage}%` }}
                                            />
                                        </div>
                                        <span className="host-dashboard__dist-percent">{percentage}%</span>
                                        <span className="host-dashboard__dist-count">({count})</span>
                                    </div>
                                );
                            })}
                        </div>

                        <div className="host-dashboard__result-stats">
                            <span>{revealData.correctCount} / {revealData.totalActive} correct</span>
                        </div>

                        {/* Auto-transition countdown */}
                        {countdown !== null && countdown > 0 && !isPaused && (
                            <div className="host-dashboard__countdown">
                                <span>Next question in</span>
                                <div className="host-dashboard__countdown-number">{countdown}</div>
                            </div>
                        )}

                        {/* Quizmaster pause/resume controls */}
                        {isQuizmaster && (
                            <div className="host-dashboard__transition-controls">
                                {!isPaused ? (
                                    <button
                                        className="host-dashboard__control-btn host-dashboard__control-btn--pause"
                                        onClick={handlePause}
                                    >
                                        ⏸️ Pause Auto-Advance
                                    </button>
                                ) : (
                                    <button
                                        className="host-dashboard__control-btn host-dashboard__control-btn--resume"
                                        onClick={handleResume}
                                    >
                                        ▶️ Resume
                                    </button>
                                )}
                                <button
                                    className="host-dashboard__control-btn"
                                    onClick={nextQuestion}
                                >
                                    ⏭️ Next Now
                                </button>
                            </div>
                        )}

                        <Leaderboard players={leaderboard} />
                    </div>
                )}

                {/* Game Ended State */}
                {gameStatus === 'ENDED' && (
                    <div className="host-dashboard__ended">
                        <h2>🎉 Game Over!</h2>
                        <Leaderboard players={leaderboard} />
                        <button
                            className="host-dashboard__home-btn"
                            onClick={() => navigate('/')}
                        >
                            Back to Home
                        </button>
                    </div>
                )}
            </main>
        </div>
    );
}
