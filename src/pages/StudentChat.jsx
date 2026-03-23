import { useState, useCallback, useEffect, useRef } from 'react';
import Sidebar from '../components/Sidebar';
import ModeSelector from '../components/ModeSelector';
import ChatWindow from '../components/ChatWindow';
import FileUpload from '../components/FileUpload';
import { WELCOME_MESSAGES } from '../constants/prompts';
import './StudentChat.css';

export default function StudentChat({ token, user, onLogout }) {
  const [mode, setMode] = useState('resume');
  const [messages, setMessages] = useState([
    { role: 'assistant', content: WELCOME_MESSAGES.resume },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Sessions
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const sessionDirty = useRef(false); // track whether messages changed

  // Slash-command file picker
  const [showFilePicker, setShowFilePicker] = useState(false);
  const [adminFiles, setAdminFiles] = useState([]);
  const [attachedFile, setAttachedFile] = useState(null); // { id, filename }

  // ── Load sessions on mount ──────────────────────────────────────
  useEffect(() => {
    if (!token) return;
    fetch('/api/sessions', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => r.json())
      .then(data => {
        setSessions(data.sessions || []);
        // auto-select most recent or create new
        if (data.sessions?.length > 0) {
          loadSession(data.sessions[0].id);
        } else {
          createNewSession('resume');
        }
      })
      .catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // ── Prefetch admin files for slash-command ─────────────────────
  useEffect(() => {
    fetch('/api/admin-files/public')
      .then(r => r.json())
      .then(data => setAdminFiles(data.files || []))
      .catch(() => {});
  }, []);

  // ── Persist messages when they change ──────────────────────────
  useEffect(() => {
    if (!activeSessionId || !token || !sessionDirty.current) return;
    const timeout = setTimeout(() => {
      // Derive title from first user message
      const firstUser = messages.find(m => m.role === 'user');
      const title = firstUser
        ? firstUser.content.slice(0, 50).replace(/\n/g, ' ')
        : 'New Chat';

      fetch(`/api/sessions/${activeSessionId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ messages, title, mode }),
      }).then(() => {
        // Update sidebar title + count
        setSessions(prev =>
          prev.map(s =>
            s.id === activeSessionId
              ? { ...s, title, messageCount: messages.length, updatedAt: new Date().toISOString() }
              : s
          )
        );
      }).catch(() => {});
    }, 600);
    return () => clearTimeout(timeout);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages]);

  // ── Session helpers ────────────────────────────────────────────
  async function loadSession(id) {
    try {
      const res = await fetch(`/api/sessions/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.messages) {
        setMessages(data.messages);
        setMode(data.mode || 'resume');
        setActiveSessionId(id);
        sessionDirty.current = false;
      }
    } catch {
      // If session not found, create new
      createNewSession('resume');
    }
  }

  async function createNewSession(newMode = mode) {
    try {
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ mode: newMode }),
      });
      const data = await res.json();
      setActiveSessionId(data.id);
      setMode(newMode);
      setMessages([{ role: 'assistant', content: WELCOME_MESSAGES[newMode] }]);
      sessionDirty.current = false;
      setSessions(prev => [
        { id: data.id, title: 'New Chat', mode: newMode, messageCount: 0, updatedAt: data.createdAt },
        ...prev,
      ]);
    } catch {}
  }

  async function deleteSession(id) {
    try {
      await fetch(`/api/sessions/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      setSessions(prev => prev.filter(s => s.id !== id));
      if (id === activeSessionId) {
        const remaining = sessions.filter(s => s.id !== id);
        if (remaining.length > 0) {
          loadSession(remaining[0].id);
        } else {
          createNewSession('resume');
        }
      }
    } catch {}
  }

  // Switch mode → new session
  function handleModeChange(newMode) {
    createNewSession(newMode);
    setInput('');
    setAttachedFile(null);
  }

  // ── Send message ──────────────────────────────────────────────
  const sendMessage = useCallback(async (userText) => {
    if (!userText.trim() || isLoading) return;

    const userMsg = { role: 'user', content: userText };
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setInput('');
    setIsLoading(true);
    sessionDirty.current = true;

    try {
      // Optionally fetch RAG context from attached admin file
      let ragContext = '';
      if (attachedFile) {
        try {
          const ctxRes = await fetch(`/api/admin-files/${attachedFile.id}/context`);
          const ctxData = await ctxRes.json();
          ragContext = ctxData.context || '';
        } catch {}
        setAttachedFile(null);
      }

      const history = updatedMessages
        .filter(m => m.role === 'user' || m.role === 'assistant')
        .slice(-20)
        .map(m => ({ role: m.role, content: m.content }));

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history, mode, ragContext }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Chat request failed');

      setMessages(prev => [...prev, { role: 'assistant', content: data.reply }]);
      sessionDirty.current = true;
    } catch (err) {
      setMessages(prev => [
        ...prev,
        { role: 'assistant', content: `⚠️ **Error:** ${err.message}. Please try again.` },
      ]);
    } finally {
      setIsLoading(false);
    }
  }, [messages, mode, isLoading, attachedFile]);

  // ── File text extraction ──────────────────────────────────────
  function handleTextExtracted(text, filename) {
    const prefix = `[Uploaded: ${filename}]\n\n`;
    const full = prefix + text;
    if (!input.trim()) {
      setInput(full);
    } else {
      sendMessage(input + '\n\n' + full);
    }
  }

  // ── Input handlers ────────────────────────────────────────────
  function handleInputChange(e) {
    const val = e.target.value;
    setInput(val);

    // Slash command: show file picker when user types "/" at start or after newline
    if (val.endsWith('/') && adminFiles.length > 0) {
      setShowFilePicker(true);
    } else {
      setShowFilePicker(false);
    }
  }

  function handleFileSelect(file) {
    setAttachedFile(file);
    setInput(prev => prev.replace(/\/$/, '') + `[📎 ${file.filename}] `);
    setShowFilePicker(false);
  }

  function handleSubmit(e) {
    e.preventDefault();
    sendMessage(input);
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
    if (e.key === 'Escape') {
      setShowFilePicker(false);
    }
  }

  function handleLogout() {
    localStorage.removeItem('biocareer_token');
    localStorage.removeItem('biocareer_user');
    onLogout();
  }

  return (
    <div className="app-layout">
      <Sidebar
        sessions={sessions}
        activeSessionId={activeSessionId}
        onSelectSession={loadSession}
        onNewChat={() => createNewSession(mode)}
        onDeleteSession={deleteSession}
        userEmail={user?.email || ''}
        onLogout={handleLogout}
      />

      <div className="student-chat">
        <ModeSelector activeMode={mode} onModeChange={handleModeChange} />

        <ChatWindow messages={messages} isLoading={isLoading} />

        <div className="input-area">
          {attachedFile && (
            <div className="attached-file">
              📎 {attachedFile.filename}
              <button onClick={() => setAttachedFile(null)} className="remove-attached">✕</button>
            </div>
          )}

          {showFilePicker && (
            <div className="file-picker">
              <div className="file-picker-header">📁 Attach a knowledge file</div>
              {adminFiles.map(f => (
                <button
                  key={f.id}
                  className="file-picker-item"
                  onClick={() => handleFileSelect(f)}
                >
                  📄 {f.filename}
                </button>
              ))}
            </div>
          )}

          <form className="chat-input-bar" onSubmit={handleSubmit}>
            <FileUpload onTextExtracted={handleTextExtracted} disabled={isLoading} />
            <textarea
              className="chat-input"
              value={input}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              placeholder="Type / to attach a file, or ask about biotech careers…"
              rows={1}
              disabled={isLoading}
            />
            <button
              type="submit"
              className="send-btn"
              disabled={isLoading || !input.trim()}
              title="Send message"
            >
              ➤
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
