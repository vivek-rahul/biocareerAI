import { useState } from 'react';
import './ModeSelector.css';

const MODES = [
  { id: 'resume',     label: '📄 Resume Review',    emoji: '📄' },
  { id: 'interview',  label: '🎤 Interview Practice', emoji: '🎤' },
  { id: 'softskills', label: '🤝 Soft Skills',       emoji: '🤝' },
];

export default function ModeSelector({ activeMode, onModeChange }) {
  return (
    <div className="mode-selector">
      {MODES.map(m => (
        <button
          key={m.id}
          className={`mode-btn ${activeMode === m.id ? 'active' : ''}`}
          onClick={() => onModeChange(m.id)}
          title={m.label}
        >
          <span className="mode-emoji">{m.emoji}</span>
          <span className="mode-label">{m.label.replace(m.emoji + ' ', '')}</span>
        </button>
      ))}
    </div>
  );
}
