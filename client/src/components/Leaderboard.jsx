import './Leaderboard.css';

export function Leaderboard({ players, currentPlayerId }) {
    if (!players || players.length === 0) {
        return null;
    }

    return (
        <div className="leaderboard">
            <h3 className="leaderboard__title">🏆 Leaderboard</h3>
            <div className="leaderboard__list">
                {players.map((player, index) => (
                    <div
                        key={player.playerId}
                        className={`leaderboard__item ${player.playerId === currentPlayerId ? 'leaderboard__item--you' : ''} ${!player.isActive ? 'leaderboard__item--inactive' : ''}`}
                    >
                        <div className="leaderboard__rank">
                            {index === 0 && '🥇'}
                            {index === 1 && '🥈'}
                            {index === 2 && '🥉'}
                            {index > 2 && <span className="leaderboard__rank-number">{player.rank}</span>}
                        </div>
                        <div className="leaderboard__info">
                            <span className="leaderboard__name">
                                {player.nickname}
                                {player.playerId === currentPlayerId && <span className="leaderboard__you-badge">YOU</span>}
                            </span>
                            {!player.isActive && <span className="leaderboard__status">Disconnected</span>}
                        </div>
                        <div className="leaderboard__score">{player.score.toLocaleString()}</div>
                    </div>
                ))}
            </div>
        </div>
    );
}
