import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGameSocket } from '../hooks/useGameSocket';
import { Timer } from '../components/Timer';
import { SuccessBar } from '../components/SuccessBar';
import { QuestionCard } from '../components/QuestionCard';
import { AnswerOption } from '../components/AnswerOption';
import { Leaderboard } from '../components/Leaderboard';
import './PlayerGame.css';

export function PlayerGame() {
    const navigate = useNavigate();
    const {
        isConnected,
        isHost,
        roomCode,
        gameStatus,
        gameState,
        playerId,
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
        submitAnswer,
        startGame
    } = useGameSocket();

    const [selectedAnswer, setSelectedAnswer] = useState(null);
    const [countdown, setCountdown] = useState(null);
    const [currentQuestionId, setCurrentQuestionId] = useState(null);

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

    // Reset selection when a new question arrives (check by question ID)
    useEffect(() => {
        if (currentQuestion && currentQuestion.id !== currentQuestionId) {
            setCurrentQuestionId(currentQuestion.id);
            setSelectedAnswer(null);
            setCountdown(null);
        }
    }, [currentQuestion, currentQuestionId]);

    const handleSelectAnswer = (index) => {
        // Only allow if not already answered
        if (hasAnswered) return;
        setSelectedAnswer(index);
        submitAnswer(index);
    };

    if (!isConnected) {
        return (
            <div className="player-game player-game--loading">
                <p>Connecting to server...</p>
            </div>
        );
    }

    return (
        <div className="player-game">
            {/* Waiting in Lobby - Now with live player list */}
            {gameStatus === 'LOBBY' && (
                <div className="player-game__waiting">
                    <div className="player-game__waiting-icon">🎮</div>

                    {/* Different message for host vs player */}
                    {isHost ? (
                        <>
                            <h2>You're the Host!</h2>
                            <p>Share this code with your friends:</p>
                            <div className="player-game__room-code">
                                {roomCode?.split('').map((char, i) => (
                                    <span key={i} className="player-game__code-char">{char}</span>
                                ))}
                            </div>
                        </>
                    ) : (
                        <>
                            <h2>Waiting for Host</h2>
                            <p>The game will start soon...</p>
                        </>
                    )}

                    {/* Live Player List */}
                    {players.length > 0 && (
                        <div className="player-game__lobby-players">
                            <h3>Players in Lobby ({players.length})</h3>
                            <div className="player-game__player-list">
                                {players.map(player => (
                                    <div key={player.playerId} className="player-game__player-item">
                                        <div className="player-game__player-avatar">
                                            {player.nickname.charAt(0).toUpperCase()}
                                        </div>
                                        <span className="player-game__player-name">
                                            {player.nickname}
                                        </span>
                                        {player.isHost && (
                                            <span className="player-game__host-badge">👑</span>
                                        )}
                                        <span className="player-game__status-dot">🟢</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Start Game Button for Host */}
                    {isHost ? (
                        <button
                            className="player-game__start-btn"
                            onClick={startGame}
                            disabled={activePlayersCount < 1}
                        >
                            🎮 Start Game
                        </button>
                    ) : (
                        <div className="player-game__waiting-dots">
                            <span></span><span></span><span></span>
                        </div>
                    )}
                </div>
            )}

            {/* Playing - Question Active - ONLY show when QUESTION_ACTIVE, not during reveal or transition */}
            {gameStatus === 'IN_PROGRESS' && currentQuestion && gameState === 'QUESTION_ACTIVE' && (
                <div key={currentQuestion.id} className="player-game__active">
                    <div className="player-game__header">
                        <Timer endTime={roundEndTime} />
                    </div>

                    <QuestionCard
                        question={currentQuestion.text}
                        questionNumber={currentQuestion.questionNumber}
                        totalQuestions={currentQuestion.totalQuestions}
                    />

                    <div className="player-game__options">
                        {currentQuestion.options.map((option, index) => (
                            <AnswerOption
                                key={index}
                                option={option}
                                index={index}
                                onSelect={handleSelectAnswer}
                                disabled={hasAnswered}
                                selected={selectedAnswer === index}
                                isCorrect={false}
                                showResult={false}
                            />
                        ))}
                    </div>

                    {hasAnswered && (
                        <div className="player-game__waiting-feedback">
                            <div className="player-game__feedback-content">
                                {answerResult?.isCorrect ? (
                                    <>
                                        <span className="player-game__feedback-icon">✅</span>
                                        <span>Correct! Waiting for others...</span>
                                    </>
                                ) : (
                                    <>
                                        <span className="player-game__feedback-icon">❌</span>
                                        <span>Incorrect. Waiting for others...</span>
                                    </>
                                )}
                            </div>
                        </div>
                    )}

                    <div className="player-game__success-bar">
                        <SuccessBar
                            correctCount={answerProgress.correctCount}
                            totalActive={answerProgress.totalActive || activePlayersCount}
                            threshold={0.5}
                        />
                    </div>
                </div>
            )}

            {/* Reveal Phase - Show answer results (also during auto-transition) */}
            {gameStatus === 'IN_PROGRESS' && (gameState === 'REVEAL_PHASE' || gameState === 'AUTO_TRANSITION') && revealData && (
                <div className="player-game__reveal">
                    <div className="player-game__reveal-header">
                        {revealData.reason === 'THRESHOLD_MET' && (
                            <div className="player-game__result-badge player-game__result-badge--sudden">
                                ⚡ Sudden Death!
                            </div>
                        )}
                        {revealData.reason === 'TIME_UP' && (
                            <div className="player-game__result-badge">
                                ⏱️ Time's Up!
                            </div>
                        )}
                        {revealData.reason === 'ALL_ANSWERED' && (
                            <div className="player-game__result-badge">
                                ✅ All Answered!
                            </div>
                        )}
                    </div>

                    <h3 className="player-game__reveal-title">Answer Reveal</h3>

                    {/* Answer Distribution */}
                    <div className="player-game__answer-distribution">
                        {['A', 'B', 'C', 'D'].map((letter, index) => {
                            const count = revealData.answerDistribution?.[index] || 0;
                            const total = revealData.totalActive || 1;
                            const percentage = Math.round((count / total) * 100);
                            const isCorrect = index === revealData.correctOption;
                            const isSelected = index === selectedAnswer;

                            return (
                                <div
                                    key={index}
                                    className={`player-game__answer-bar 
                                        ${isCorrect ? 'player-game__answer-bar--correct' : ''}
                                        ${isSelected && !isCorrect ? 'player-game__answer-bar--wrong' : ''}
                                        ${isSelected ? 'player-game__answer-bar--selected' : ''}
                                    `}
                                >
                                    <div className="player-game__answer-bar-label">
                                        <span className="player-game__answer-letter">{letter}</span>
                                        {isCorrect && <span className="player-game__correct-mark">✓</span>}
                                        {isSelected && !isCorrect && <span className="player-game__wrong-mark">✗</span>}
                                    </div>
                                    <div className="player-game__answer-bar-track">
                                        <div
                                            className="player-game__answer-bar-fill"
                                            style={{ width: `${percentage}%` }}
                                        />
                                    </div>
                                    <span className="player-game__answer-percentage">{percentage}%</span>
                                </div>
                            );
                        })}
                    </div>

                    <p className="player-game__result-stats">
                        {revealData.correctCount} / {revealData.totalActive} players got it right
                    </p>

                    {/* Auto-transition countdown */}
                    {countdown !== null && countdown > 0 && (
                        <div className="player-game__countdown">
                            <span>Next question in</span>
                            <div className="player-game__countdown-number">{countdown}</div>
                        </div>
                    )}

                    {/* Mini Leaderboard */}
                    {leaderboard.length > 0 && (
                        <div className="player-game__mini-leaderboard">
                            <Leaderboard players={leaderboard.slice(0, 5)} currentPlayerId={playerId} />
                        </div>
                    )}
                </div>
            )}

            {/* Fallback - Show if game is in progress but data is syncing */}
            {gameStatus === 'IN_PROGRESS' && !currentQuestion && !revealData && (
                <div className="player-game__waiting">
                    <div className="player-game__waiting-dots">
                        <span></span><span></span><span></span>
                    </div>
                    <p>Preparing next question...</p>
                </div>
            )}

            {/* Game Ended */}
            {gameStatus === 'ENDED' && (
                <div className="player-game__ended">
                    <h2>🎉 Game Over!</h2>
                    <Leaderboard players={leaderboard} currentPlayerId={playerId} />
                    <button
                        className="player-game__home-btn"
                        onClick={() => navigate('/')}
                    >
                        Back to Home
                    </button>
                </div>
            )}
        </div>
    );
}
