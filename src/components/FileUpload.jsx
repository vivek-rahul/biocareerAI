import { useRef, useState, useEffect } from 'react';
import { recognizeImage } from '../utils/ocr';
import './FileUpload.css';

export default function FileUpload({ onTextExtracted, disabled }) {
  const [dragActive, setDragActive] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [status, setStatus] = useState('');
  const inputRef = useRef(null);

  async function handleFiles(files) {
    if (!files || files.length === 0) return;
    const file = files[0];

    setProcessing(true);
    setStatus(`Processing ${file.name}…`);

    try {
      // Image → OCR
      if (file.type.startsWith('image/')) {
        const text = await recognizeImage(file);
        if (text) {
          onTextExtracted(text, file.name);
          setStatus(`✅ Extracted text from ${file.name}`);
        } else {
          setStatus('⚠️ No text found in image');
        }
      }
      // Plain text / markdown
      else if (file.type.startsWith('text/') || file.name.endsWith('.md')) {
        const text = await file.text();
        onTextExtracted(text, file.name);
        setStatus(`✅ Loaded ${file.name}`);
      }
      // JSON
      else if (file.type === 'application/json') {
        const text = await file.text();
        onTextExtracted(text, file.name);
        setStatus(`✅ Loaded ${file.name}`);
      }
      // PDF — read as text (basic extraction)
      else {
        const text = await file.text();
        if (text.trim().length > 20) {
          onTextExtracted(text, file.name);
          setStatus(`✅ Loaded ${file.name}`);
        } else {
          setStatus('⚠️ Could not extract text. Try pasting instead.');
        }
      }
    } catch (err) {
      console.error('File processing error:', err);
      setStatus('❌ Error processing file');
    } finally {
      setProcessing(false);
    }
  }

  function handleDrop(e) {
    e.preventDefault();
    setDragActive(false);
    handleFiles(e.dataTransfer.files);
  }

  // Listen for paste events on the document so we catch
  // Ctrl+V in the textarea as well
  useEffect(() => {
    function handlePaste(e) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          e.preventDefault();
          handleFiles([item.getAsFile()]);
          return;
        }
      }
      // If a file was pasted (non-image), also handle it
      for (const item of items) {
        if (item.kind === 'file') {
          e.preventDefault();
          handleFiles([item.getAsFile()]);
          return;
        }
      }
    }

    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onTextExtracted]);

  return (
    <div
      className={`file-upload ${dragActive ? 'drag-active' : ''}`}
      onDragOver={e => { e.preventDefault(); setDragActive(true); }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*,.txt,.md,.json,.pdf"
        onChange={e => handleFiles(e.target.files)}
        hidden
      />
      <button
        className="upload-btn"
        onClick={() => inputRef.current?.click()}
        disabled={disabled || processing}
        title="Upload file or image"
      >
        {processing ? '⏳' : '📎'}
      </button>
      {status && <span className="upload-status">{status}</span>}
    </div>
  );
}
