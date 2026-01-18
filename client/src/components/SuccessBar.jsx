import './SuccessBar.css';

export function SuccessBar({ correctCount, totalActive, threshold = 0.5 }) {
    const percentage = totalActive > 0 ? (correctCount / totalActive) * 100 : 0;
    const thresholdPercent = threshold * 100;
    const isNearThreshold = percentage >= thresholdPercent - 10;

    return (
        <div className="success-bar">
            <div className="success-bar__header">
                <span className="success-bar__label">Correct Answers</span>
                <span className="success-bar__count">{correctCount}/{totalActive}</span>
            </div>

            <div className="success-bar__track">
                <div
                    className={`success-bar__fill ${isNearThreshold ? 'success-bar__fill--near' : ''}`}
                    style={{ width: `${percentage}%` }}
                />
                <div
                    className="success-bar__threshold"
                    style={{ left: `${thresholdPercent}%` }}
                >
                    <span className="success-bar__threshold-label">{thresholdPercent}%</span>
                </div>
            </div>

            <div className="success-bar__footer">
                <span className="success-bar__percentage">{Math.round(percentage)}%</span>
                {isNearThreshold && (
                    <span className="success-bar__warning">⚡ Threshold approaching!</span>
                )}
            </div>
        </div>
    );
}
