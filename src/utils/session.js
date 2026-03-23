// ── Session management ────────────────────────────────────────────
// Generates and persists a unique session ID in localStorage so that
// student-uploaded documents are scoped to their browser session.

import { v4 as uuidv4 } from 'uuid';

const SESSION_KEY = 'biocareer_session_id';

export function getSessionId() {
  let id = localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = uuidv4();
    localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}
