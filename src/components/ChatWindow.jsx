import { useRef, useEffect } from 'react';
import MessageBubble from './MessageBubble';
import './ChatWindow.css';

export default function ChatWindow({ messages, isLoading }) {
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  return (
    <div className="chat-window">
      {messages.length === 0 && !isLoading && (
        <div className="chat-empty">
          <span className="chat-empty-icon">🧬</span>
          <h2>BioCareer AI</h2>
          <p>Your biotechnology career assistant. Choose a mode above and start chatting!</p>
        </div>
      )}

      {messages.map((msg, i) => (
        <MessageBubble key={i} role={msg.role} content={msg.content} />
      ))}

      {isLoading && (
        <div className="message-bubble assistant">
          <div className="bubble-avatar">🧬</div>
          <div className="bubble-content loading-dots">
            <span></span><span></span><span></span>
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
