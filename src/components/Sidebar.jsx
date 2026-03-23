import { useState } from 'react';
import './Sidebar.css';

export default function Sidebar({
  sessions,
  activeSessionId,
  onSelectSession,
  onNewChat,
  onDeleteSession,
  userEmail,
  onLogout,
}) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <>
      {/* Mobile hamburger */}
      <button
        className="sidebar-toggle"
        onClick={() => setCollapsed(c => !c)}
        title={collapsed ? 'Open sidebar' : 'Close sidebar'}
      >
        {collapsed ? '☰' : '✕'}
      </button>

      <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
        <div className="sidebar-header">
          <span className="sidebar-brand">🧬 BioCareer AI</span>
          <button className="new-chat-btn" onClick={onNewChat} title="New chat">
            ＋
          </button>
        </div>

        <div className="session-list">
          {sessions.length === 0 && (
            <p className="no-sessions">No conversations yet</p>
          )}
          {sessions.map(s => (
            <div
              key={s.id}
              className={`session-item ${s.id === activeSessionId ? 'active' : ''}`}
              onClick={() => { onSelectSession(s.id); setCollapsed(true); }}
            >
              <span className="session-icon">
                {s.mode === 'interview' ? '🎤' : s.mode === 'softskills' ? '🤝' : '📄'}
              </span>
              <div className="session-info">
                <span className="session-title">{s.title}</span>
                <span className="session-meta">
                  {s.messageCount || 0} msgs
                </span>
              </div>
              <button
                className="session-delete"
                onClick={e => { e.stopPropagation(); onDeleteSession(s.id); }}
                title="Delete session"
              >
                🗑
              </button>
            </div>
          ))}
        </div>

        <div className="sidebar-footer">
          <div className="sidebar-user" title={userEmail}>
            <span className="user-icon">👤</span>
            <span className="user-email">{userEmail}</span>
          </div>
          <div className="sidebar-actions">
            <a href="/admin" className="sidebar-admin-link" title="Admin Panel">⚙️ Admin</a>
            <button className="sidebar-logout" onClick={onLogout}>Logout</button>
          </div>
        </div>
      </aside>
    </>
  );
}
