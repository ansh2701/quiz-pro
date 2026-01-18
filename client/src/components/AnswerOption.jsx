import './AnswerOption.css';

export function AnswerOption({
    option,
    index,
    onSelect,
    disabled,
    selected,
    isCorrect,
    showResult
}) {
    const letters = ['A', 'B', 'C', 'D'];

    let className = 'answer-option';
    if (selected) className += ' answer-option--selected';
    if (disabled) className += ' answer-option--disabled';
    if (showResult) {
        if (isCorrect) {
            className += ' answer-option--correct';
        } else if (selected && !isCorrect) {
            className += ' answer-option--incorrect';
        }
    }

    return (
        <button
            className={className}
            onClick={() => onSelect(index)}
            disabled={disabled}
        >
            <span className="answer-option__letter">{letters[index]}</span>
            <span className="answer-option__text">{option}</span>
            {showResult && isCorrect && <span className="answer-option__icon">✓</span>}
            {showResult && selected && !isCorrect && <span className="answer-option__icon">✗</span>}
        </button>
    );
}
