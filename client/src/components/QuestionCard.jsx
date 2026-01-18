import './QuestionCard.css';

export function QuestionCard({ question, questionNumber, totalQuestions }) {
    return (
        <div className="question-card">
            <div className="question-card__header">
                <span className="question-card__number">
                    Question {questionNumber} of {totalQuestions}
                </span>
            </div>
            <h2 className="question-card__text">{question}</h2>
        </div>
    );
}
