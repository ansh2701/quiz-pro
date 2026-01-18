/**
 * Calculate score for an answer
 * @param {boolean} isCorrect - Whether the answer was correct
 * @param {number} timeRemainingMs - Milliseconds remaining when answered
 * @param {boolean} isThresholdTrigger - Whether this answer triggered the threshold
 * @returns {number} - Calculated score
 */
export function calculateScore(isCorrect, timeRemainingMs, isThresholdTrigger = false) {
    if (!isCorrect) return 0;

    const BASE_POINTS = 1000;
    const TIME_MULTIPLIER = 10; // points per second remaining
    const CLOSER_BONUS = 50;

    const timeBonus = Math.floor(timeRemainingMs / 1000) * TIME_MULTIPLIER;
    const closerBonus = isThresholdTrigger ? CLOSER_BONUS : 0;

    return BASE_POINTS + timeBonus + closerBonus;
}
