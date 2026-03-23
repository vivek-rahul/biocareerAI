// ── Browser-side OCR via Tesseract.js ─────────────────────────────
// Loads the WASM engine + language data from a CDN so the React bundle
// stays small. Returns extracted text from an image File or Blob.

import { createWorker } from 'tesseract.js';

let worker = null;

async function getWorker() {
  if (!worker) {
    worker = await createWorker('eng', 1, {
      // Use CDN for language data to avoid bundling ~15 MB of traineddata
      langPath: 'https://tessdata.projectnaptha.com/4.0.0',
    });
  }
  return worker;
}

/**
 * Recognise text in an image file.
 * @param {File|Blob} imageFile
 * @returns {Promise<string>} extracted text
 */
export async function recognizeImage(imageFile) {
  const w = await getWorker();
  const { data: { text } } = await w.recognize(imageFile);
  return text.trim();
}

/**
 * Clean up the Tesseract worker (call on unmount if desired).
 */
export async function terminateOCR() {
  if (worker) {
    await worker.terminate();
    worker = null;
  }
}
