import { useState, useEffect } from 'react';
import './Timer.css';

export function Timer({ endTime, onTimeUp }) {
    const [timeLeft, setTimeLeft] = useState(0);

    useEffect(() => {
        if (!endTime) return;

        const updateTimer = () => {
            const remaining = Math.max(0, endTime - Date.now());
            setTimeLeft(remaining);

            if (remaining <= 0 && onTimeUp) {
                onTimeUp();
            }
        };

        updateTimer();
        const interval = setInterval(updateTimer, 100);

        return () => clearInterval(interval);
    }, [endTime, onTimeUp]);

    const seconds = Math.ceil(timeLeft / 1000);
    const progress = endTime ? (timeLeft / (15 * 1000)) * 100 : 0; // Assuming 15s default

    const isLow = seconds <= 5;
    const isCritical = seconds <= 3;

    return (
        <div className={`timer ${isLow ? 'timer--low' : ''} ${isCritical ? 'timer--critical' : ''}`}>
            <div className="timer__circle">
                <svg viewBox="0 0 100 100">
                    <circle
                        className="timer__track"
                        cx="50"
                        cy="50"
                        r="45"
                    />
                    <circle
                        className="timer__progress"
                        cx="50"
                        cy="50"
                        r="45"
                        style={{
                            strokeDashoffset: 283 - (283 * progress) / 100
                        }}
                    />
                </svg>
                <span className="timer__value">{seconds}</span>
            </div>
        </div>
    );
}
