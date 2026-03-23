import { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import AuthScreen from './components/AuthScreen';
import StudentChat from './pages/StudentChat';
import AdminPanel from './pages/AdminPanel';

export default function App() {
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);

  // Restore auth from localStorage on mount
  useEffect(() => {
    const savedToken = localStorage.getItem('biocareer_token');
    const savedUser = localStorage.getItem('biocareer_user');
    if (savedToken && savedUser) {
      setToken(savedToken);
      try { setUser(JSON.parse(savedUser)); } catch { setUser(null); }
    }
  }, []);

  function handleLogin(newToken, newUser) {
    setToken(newToken);
    setUser(newUser);
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    localStorage.removeItem('biocareer_token');
    localStorage.removeItem('biocareer_user');
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/"
          element={
            token && user
              ? <StudentChat token={token} user={user} onLogout={handleLogout} />
              : <AuthScreen onLogin={handleLogin} />
          }
        />
        <Route path="/admin" element={<AdminPanel />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </BrowserRouter>
  );
}
