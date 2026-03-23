Here's the full brainstorm — architecture, tech decisions, tradeoffs, and open questions — all laid out before we write a single line of code.
  
Architecture decisions & reasoning:
GitHub Copilot SDK choice
The npm package @github-copilot/sdk doesn't actually exist as a public package for this use case. What you actually want is the openai npm package pointed at https://api.githubcopilot.com — GitHub's Copilot Chat API is OpenAI-compatible. Your PAT (with copilot scope) becomes the Bearer token. This is the cleanest approach and supports streaming out of the box.
ChromaDB hosting challenge
ChromaDB can't run inside a Netlify Function (serverless, no persistent file system, 10s timeout). The plan: run ChromaDB as a free Docker container on Render.com or Railway.app (both have free tiers). Your Netlify functions talk to it over HTTP using chromadb's JS client in HTTP mode. The CHROMA_URL goes into Netlify env vars.
OCR — Tesseract.js in a Netlify Function
Tesseract.js runs in Node.js but its WASM binary is ~10MB, which can strain Netlify's function bundle limit (50MB). The plan is to use tesseract.js with langPath pointed at a CDN rather than bundling the language data. This keeps the function lean. Alternatively, we do OCR client-side in the browser (Tesseract.js runs in-browser too), saving a round-trip entirely.
File upload flow — two scopes
Admin uploads go to a shared_docs ChromaDB collection, available to all students. Student on-the-fly uploads get ingested into a session_docs collection tagged with a session ID (stored in browser localStorage). The RAG search query hits both collections and merges results.
System prompt as a constant
One src/constants/config.js file holds: the full biotechnology career system prompt, the model name, the Copilot API endpoint, ChromaDB URL, and all mode-specific prompt prefixes (resume, interview, soft skills). The system prompt will be rich — biotech-specific vocabulary, companies (Genentech, Moderna, CRISPR Therapeutics, etc.), roles (lab technician, regulatory affairs, bioinformatics analyst), and resume/interview best practices.

File structure plan
/
├── src/
│   ├── constants/
│   │   ├── config.js          ← ALL config: model, endpoints, system prompt
│   │   └── prompts.js         ← Mode-specific prompt fragments
│   ├── components/
│   │   ├── ChatWindow.jsx
│   │   ├── MessageBubble.jsx
│   │   ├── FileUpload.jsx     ← drag/drop + paste image handler
│   │   ├── ModeSelector.jsx
│   │   └── AdminLogin.jsx
│   ├── pages/
│   │   ├── StudentChat.jsx
│   │   └── AdminPanel.jsx
│   └── utils/
│       ├── ocr.js             ← browser-side Tesseract.js
│       └── session.js         ← session ID management
├── netlify/functions/
│   ├── chat.mjs               ← Copilot proxy + RAG context injection
│   ├── ingest.mjs             ← file → chunk → embed → ChromaDB
│   ├── search.mjs             ← query → embed → semantic search
│   └── admin-upload.mjs       ← admin file upload (auth-gated)
├── netlify.toml
└── package.json

Open questions to resolve before coding
Here are a few decisions that will shape the implementation:While you answer those, here's a summary of the key tech stack locked in:
ConcernChoiceReasonFrontend frameworkReact + ViteFast dev, easy Netlify deployAI backendCopilot Chat API via openai npmOpenAI-compat, your PAT worksServerlessNetlify Functions .mjsESM native, edge-deployableVector DBChromaDB (HTTP client)Open source, hosted externallyOCRTesseract.js100% open source, no API costFile storageNetlify BlobsFirst-party, zero configConfigconstants/config.jsSingle source of truthDeploymentNetlify (frontend + functions)One netlify.toml, done

Q: For OCR / image analysis — where should it run?
A: Browser-side (Tesseract.js in-browser, faster, no bundle issues)

Q: Admin authentication — how strict?
A: Simple hashed password in env var (quick, good enough)

Q: Embedding model for ChromaDB vectors?
A: all-MiniLM via Transformers.js in-function (fully open source)

Perfect choices — all three keep the stack fully open source and lean. Here's what those decisions lock in:
OCR browser-side → Tesseract.js loads via CDN in the React app, image paste triggers recognition client-side, extracted text gets appended to the chat message before sending. Zero Netlify function overhead.
Simple hashed password → Admin sends password → admin-auth.mjs compares against bcrypt hash stored in ADMIN_PASSWORD_HASH env var → returns a signed session token (short-lived JWT, secret also in env). One env var, no external auth service.
all-MiniLM via Transformers.js → @xenova/transformers runs Xenova/all-MiniLM-L6-v2 inside the Netlify function. ~23MB model, fits well within the 50MB function limit. Produces 384-dim vectors — perfect for ChromaDB. Fully open source, no OpenAI embedding costs ever.

Here's the final pre-implementation checklist before you give the green light:
You'll need ready before running:

A GitHub PAT with copilot scope (you said you'll add this — goes into COPILOT_PAT env var)
A ChromaDB instance URL — easiest is a free Render.com Web Service running the chromadb/chroma Docker image (goes into CHROMA_URL)
ADMIN_PASSWORD_HASH — I'll include a one-time script to generate this from your chosen password
JWT_SECRET — any random 32-char string

What I'll build in order:

constants/config.js + constants/prompts.js — system prompt, all config
Netlify functions — chat.mjs, ingest.mjs, search.mjs, admin-auth.mjs, admin-upload.mjs
React components — Chat UI, file/image upload, mode selector, streaming output
Admin panel — login + file upload UI
netlify.toml + package.json + deploy instructions