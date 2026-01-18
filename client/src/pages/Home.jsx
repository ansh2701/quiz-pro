import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGameSocket } from '../hooks/useGameSocket';
import './Home.css';

export function Home() {
    const navigate = useNavigate();
    const { isConnected, createRoom, joinRoom, roomCode, roomId, error, hostMode } = useGameSocket();

    const [mode, setMode] = useState(null); // 'host' | 'join'
    const [hostModeStep, setHostModeStep] = useState(false); // Show host mode selection
    const [selectedHostMode, setSelectedHostMode] = useState('player'); // 'player' | 'quizmaster'
    const [nickname, setNickname] = useState('');
    const [hostNickname, setHostNickname] = useState(''); // Nickname for host as player
    const [joinCode, setJoinCode] = useState('');
    const [timeLimit, setTimeLimit] = useState(15);
    const [threshold, setThreshold] = useState(50);

    const handleCreateRoom = () => {
        // For host as player, we need a nickname
        if (selectedHostMode === 'player' && !hostNickname.trim()) {
            return;
        }
        createRoom({
            timeLimit,
            threshold: threshold / 100,
            hostMode: selectedHostMode,
            nickname: selectedHostMode === 'player' ? hostNickname.trim() : null
        });
    };

    const handleJoinRoom = (e) => {
        e.preventDefault();
        if (nickname.trim() && joinCode.trim()) {
            joinRoom(joinCode.trim(), nickname.trim());
        }
    };

    // Navigate when room is created/joined (use useEffect to avoid render-time navigation)
    useEffect(() => {
        if (roomCode && mode === 'host') {
            // Host as Player goes to player view, Quizmaster goes to dashboard
            if (selectedHostMode === 'player') {
                navigate(`/play`);
            } else {
                navigate(`/host/${roomCode}`);
            }
        }
    }, [roomCode, mode, navigate, selectedHostMode]);

    useEffect(() => {
        if (roomId && mode === 'join') {
            navigate(`/play`);
        }
    }, [roomId, mode, navigate]);

    return (
        <div className="home">
            <div className="home__container">
                <header className="home__header">
                    <h1 className="home__title">
                        <span className="home__title-icon">⚡</span>
                        QuizPro
                    </h1>
                    <p className="home__subtitle">Sudden Death Multiplayer Quiz</p>
                    <div className={`home__status ${isConnected ? 'home__status--connected' : ''}`}>
                        {isConnected ? '🟢 Connected' : '🔴 Connecting...'}
                    </div>
                </header>

                {!mode && (
                    <div className="home__actions">
                        <button
                            className="home__button home__button--primary"
                            onClick={() => setMode('host')}
                            disabled={!isConnected}
                        >
                            <span className="home__button-icon">🎮</span>
                            Host a Game
                        </button>
                        <button
                            className="home__button home__button--secondary"
                            onClick={() => setMode('join')}
                            disabled={!isConnected}
                        >
                            <span className="home__button-icon">🚀</span>
                            Join a Game
                        </button>
                    </div>
                )}

                {/* Host Mode Selection */}
                {mode === 'host' && !hostModeStep && (
                    <div className="home__form">
                        <h2 className="home__form-title">Choose Your Role</h2>
                        <p className="home__hint">Select how you want to participate in the game</p>

                        <div className="home__mode-cards">
                            <div
                                className={`home__mode-card ${selectedHostMode === 'player' ? 'home__mode-card--selected' : ''}`}
                                onClick={() => setSelectedHostMode('player')}
                            >
                                <div className="home__mode-icon">🎮</div>
                                <h3>Host as Player</h3>
                                <p>Compete with others</p>
                                <ul className="home__mode-features">
                                    <li>✓ Answer questions</li>
                                    <li>✓ Compete for score</li>
                                    <li>✓ Appear on leaderboard</li>
                                </ul>
                            </div>

                            <div
                                className={`home__mode-card ${selectedHostMode === 'quizmaster' ? 'home__mode-card--selected' : ''}`}
                                onClick={() => setSelectedHostMode('quizmaster')}
                            >
                                <div className="home__mode-icon">🎓</div>
                                <h3>Quizmaster Mode</h3>
                                <p>Manage the game</p>
                                <ul className="home__mode-features">
                                    <li>✓ Control game flow</li>
                                    <li>✓ Edit questions in lobby</li>
                                    <li>✓ View analytics</li>
                                </ul>
                            </div>
                        </div>

                        <div className="home__buttons">
                            <button
                                className="home__button home__button--back"
                                onClick={() => setMode(null)}
                            >
                                ← Back
                            </button>
                            <button
                                className="home__button home__button--primary"
                                onClick={() => setHostModeStep(true)}
                            >
                                Continue →
                            </button>
                        </div>
                    </div>
                )}

                {/* Game Settings */}
                {mode === 'host' && hostModeStep && (
                    <div className="home__form">
                        <h2 className="home__form-title">Game Settings</h2>
                        <p className="home__hint">Mode: {selectedHostMode === 'player' ? '🎮 Host as Player' : '🎓 Quizmaster'}</p>

                        {/* Nickname input for Host as Player */}
                        {selectedHostMode === 'player' && (
                            <div className="home__field">
                                <label className="home__label">Your Nickname</label>
                                <input
                                    type="text"
                                    value={hostNickname}
                                    onChange={(e) => setHostNickname(e.target.value)}
                                    placeholder="Enter your nickname"
                                    className="home__input"
                                    maxLength={20}
                                />
                            </div>
                        )}

                        <div className="home__field">
                            <label className="home__label">Time per Question</label>
                            <div className="home__slider-container">
                                <input
                                    type="range"
                                    min="5"
                                    max="30"
                                    value={timeLimit}
                                    onChange={(e) => setTimeLimit(Number(e.target.value))}
                                    className="home__slider"
                                />
                                <span className="home__slider-value">{timeLimit}s</span>
                            </div>
                        </div>

                        <div className="home__field">
                            <label className="home__label">Sudden Death Threshold</label>
                            <div className="home__slider-container">
                                <input
                                    type="range"
                                    min="25"
                                    max="100"
                                    step="5"
                                    value={threshold}
                                    onChange={(e) => setThreshold(Number(e.target.value))}
                                    className="home__slider"
                                />
                                <span className="home__slider-value">{threshold}%</span>
                            </div>
                            <p className="home__hint">
                                Round ends early when {threshold}% of players answer correctly
                            </p>
                        </div>

                        <div className="home__buttons">
                            <button
                                className="home__button home__button--back"
                                onClick={() => setHostModeStep(false)}
                            >
                                ← Back
                            </button>
                            <button
                                className="home__button home__button--primary"
                                onClick={handleCreateRoom}
                                disabled={selectedHostMode === 'player' && !hostNickname.trim()}
                            >
                                Create Room
                            </button>
                        </div>
                    </div>
                )}

                {mode === 'join' && (
                    <form className="home__form" onSubmit={handleJoinRoom}>
                        <h2 className="home__form-title">Join Game</h2>

                        <div className="home__field">
                            <label className="home__label">Your Nickname</label>
                            <input
                                type="text"
                                value={nickname}
                                onChange={(e) => setNickname(e.target.value)}
                                placeholder="Enter your nickname"
                                className="home__input"
                                maxLength={20}
                                autoFocus
                            />
                        </div>

                        <div className="home__field">
                            <label className="home__label">Room Code</label>
                            <input
                                type="text"
                                value={joinCode}
                                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                                placeholder="Enter 6-digit code"
                                className="home__input home__input--code"
                                maxLength={6}
                            />
                        </div>

                        {error && <div className="home__error">{error}</div>}

                        <div className="home__buttons">
                            <button
                                type="button"
                                className="home__button home__button--back"
                                onClick={() => setMode(null)}
                            >
                                ← Back
                            </button>
                            <button
                                type="submit"
                                className="home__button home__button--primary"
                                disabled={!nickname.trim() || joinCode.length !== 6}
                            >
                                Join Room
                            </button>
                        </div>
                    </form>
                )}

                <footer className="home__footer">
                    <p>Built with ⚡ WebSockets for real-time gameplay</p>
                </footer>
            </div>
        </div>
    );
}
