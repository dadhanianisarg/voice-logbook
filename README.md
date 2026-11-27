# Voice Logbook

A voice-first pre-shift inspection and fault-reporting web app for heavy-machine operators in India.

## Quick Start

```bash
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000).

No `.env` file or API keys are needed. The app starts with keyword-based parsing. To enable LLM-powered parsing, copy `.env.example` to `.env` and add your Gemini API key.

## Development

```bash
# Install dependencies
cd client && npm install && cd ..
cd server && npm install && cd ..

# Run frontend dev server (port 5173, proxies /api to 3000)
cd client && npm run dev

# Run backend (port 3000)
cd server && npm start
```

## Architecture

- **Frontend**: React + Vite, Web Speech API for voice recognition and TTS
- **Backend**: Express, serves built frontend + `/api/parse` endpoint
- **Storage**: localStorage (mock backend)
- **Docker**: Multi-stage build (Node 20 Alpine)

## Features

- 🎤 Voice-first operator flow: inspection, fault notes, service queries
- 🌐 Hindi, Tamil, Telugu, English with Hinglish/mixed-language support
- 📋 Structured checklist from natural speech
- 📱 Simulated WhatsApp/SMS alerts for supervisors
- 👷 Supervisor dashboard with fault management
- ⚠️ Safety: voice never controls machinery

See [docs/RULES.md](docs/RULES.md) for build rules.
