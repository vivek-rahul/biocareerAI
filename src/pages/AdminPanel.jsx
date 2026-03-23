import { useState, useRef, useEffect } from 'react';
import AdminLogin from '../components/AdminLogin';
import './AdminPanel.css';

export default function AdminPanel() {
  const [token, setToken] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState('');
  const [serverFiles, setServerFiles] = useState([]);  // persisted files from server
  const inputRef = useRef(null);

  // Fetch existing files when logged in
  useEffect(() => {
    if (!token) return;
    fetchFiles();
  }, [token]);

  async function fetchFiles() {
    try {
      const res = await fetch('/api/admin-files', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setServerFiles(data.files || []);
    } catch {}
  }

  async function handleUpload(file) {
    if (!file) return;
    setUploading(true);
    setStatus(`Uploading ${file.name}…`);

    try {
      const text = await file.text();

      const res = await fetch('/api/admin-upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text, filename: file.name }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Upload failed');
      }

      setStatus(`✅ ${file.name} — ${data.chunksAdded} chunks ingested`);
      fetchFiles(); // refresh list
    } catch (err) {
      setStatus(`❌ ${err.message}`);
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(fileId, filename) {
    if (!window.confirm(`Delete "${filename}"? This will remove it from the knowledge base.`)) return;

    try {
      const res = await fetch(`/api/admin-files/${fileId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');

      setStatus(`🗑 Deleted ${filename} — removed ${data.removedVectors} chunks`);
      fetchFiles();
    } catch (err) {
      setStatus(`❌ ${err.message}`);
    }
  }

  if (!token) {
    return <AdminLogin onLogin={setToken} />;
  }

  return (
    <div className="admin-panel">
      <header className="admin-header">
        <div className="admin-brand">
          <span>🔧</span>
          <h1>Admin Panel</h1>
        </div>
        <div className="admin-actions">
          <a href="/" className="back-link">← Back to Chat</a>
          <button className="logout-btn" onClick={() => setToken(null)}>Logout</button>
        </div>
      </header>

      <main className="admin-main">
        <section className="upload-section">
          <h2>Upload Documents</h2>
          <p>Upload text files, markdown, or other documents to the shared knowledge base. These will be available to all students via RAG search.</p>

          <div
            className={`drop-zone ${uploading ? 'uploading' : ''}`}
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); handleUpload(e.dataTransfer.files[0]); }}
            onClick={() => inputRef.current?.click()}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".txt,.md,.json,.csv"
              onChange={e => handleUpload(e.target.files[0])}
              hidden
            />
            <span className="drop-icon">{uploading ? '⏳' : '📁'}</span>
            <p>{uploading ? 'Processing…' : 'Drop a file here or click to upload'}</p>
          </div>

          {status && <p className="upload-status">{status}</p>}
        </section>

        <section className="files-section">
          <h2>Knowledge Base Files</h2>
          {serverFiles.length === 0 ? (
            <p className="no-files">No files uploaded yet.</p>
          ) : (
            <table className="files-table">
              <thead>
                <tr><th>File</th><th>Chunks</th><th>Uploaded</th><th></th></tr>
              </thead>
              <tbody>
                {serverFiles.map(f => (
                  <tr key={f.id}>
                    <td>{f.filename}</td>
                    <td>{f.chunks}</td>
                    <td>{new Date(f.uploadedAt).toLocaleDateString()}</td>
                    <td>
                      <button
                        className="delete-file-btn"
                        onClick={() => handleDelete(f.id, f.filename)}
                        title="Delete file"
                      >
                        🗑
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </div>
  );
}
