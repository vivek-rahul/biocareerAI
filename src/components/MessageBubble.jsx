import ReactMarkdown from 'react-markdown';
import './MessageBubble.css';

export default function MessageBubble({ role, content }) {
  const isUser = role === 'user';

  return (
    <div className={`message-bubble ${isUser ? 'user' : 'assistant'}`}>
      <div className="bubble-avatar">
        {isUser ? '🧑‍🎓' : '🧬'}
      </div>
      <div className="bubble-content">
        {isUser ? (
          <p>{content}</p>
        ) : (
          <ReactMarkdown>{content}</ReactMarkdown>
        )}
      </div>
    </div>
  );
}
