# Dranzer Audio Generation

A streamlined commercial voiceover and text-to-speech web application for turning scripts into studio-clean 24 kHz WAV audio directly in the browser.

**Live Website:** [https://ais-pre-l67dspp523hnlabpdna5gj-757042473226.asia-southeast1.run.app](https://ais-pre-l67dspp523hnlabpdna5gj-757042473226.asia-southeast1.run.app)

## Features

- **Upload or Paste Scripts**: Drag and drop or upload `.txt`, `.md`, and `.srt` files (subtitle timestamps are stripped automatically), or type and edit directly in the editor with live word count and estimated read time.
- **Voice Selection & Style Direction**: Choose from 5 studio voices (`Kore`, `Zephyr`, `Puck`, `Charon`, `Fenrir`) and guide tone, accent, and cadence with optional voice & pacing notes.
- **15s–60s Audio Duration Slider**: Dial in a target read duration from 15 to 60 seconds with quick landmark presets (`15s`, `30s`, `45s`, `60s`) and optional one-click **Fit script** copy adaptation.
- **Interactive Waveform & Cross-Fade Auditioning**: Real Web Audio API waveform visualization with click-to-seek playback and smooth 240ms equal-power cross-fading when clicking between generated takes.
- **Browser WAV Export**: Download any generated take directly as a 24 kHz mono 16-bit `.wav` file.

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide icons, Web Audio API
- **Backend**: Node.js, Express (`server.ts`), Vite middleware in development
- **Speech & Copy Models**: `@google/genai` SDK (`gemini-3.8-flash-tts` for speech synthesis, `gemini-4-hydrogen` for optional script timing fit)

## Getting Started

### Prerequisites

- Node.js 20+ (Node.js 22+ recommended)
- A Gemini API key (`GEMINI_API_KEY`)

### Local Development

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create a `.env` file from `.env.example` and add your API key:
   ```bash
   cp .env.example .env
   ```
   ```env
   GEMINI_API_KEY="your_gemini_api_key_here"
   ```

3. Start the development server (runs Express + Vite on port `3000`):
   ```bash
   npm run dev
   ```

4. Open `http://localhost:3000` in your browser.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Express + Vite dev server on port `3000` |
| `npm run build` | Build the production frontend bundle into `dist/` |
| `npm start` | Run the production Express server (`NODE_ENV=production`) |
| `npm run lint` | Run TypeScript type-checking (`tsc --noEmit`) |

## Server API Endpoints

- `POST /api/tts/generate` — Synthesizes a script into a 24 kHz WAV file (base64 + duration metadata) using `gemini-3.8-flash-tts`.
- `POST /api/script/polish` — Adapts script copy length to match a chosen target duration (`15s`–`60s`) using `gemini-4-hydrogen`.

## Deployment

When deploying to a Node.js host (Cloud Run, Render, Railway, Fly.io, etc.):

1. Set the environment variables `GEMINI_API_KEY` and `NODE_ENV=production`.
2. Build command: `npm run build`
3. Start command: `npm start`
