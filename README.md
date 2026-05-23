<p align="center">
  <img src="banner.png" alt="MATRIXON Agentic Browser" width="100%"/>
</p>

<h1 align="center">MATRIXON Agentic Browser</h1>

<p align="center">
  <b>Open-source desktop browser with a fully local AI assistant.</b><br/>
  No cloud, no API keys — your LLM runs on your hardware via <code>llama.cpp</code>.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/platform-Windows-blue?style=flat-square" alt="Windows"/>
  <img src="https://img.shields.io/badge/engine-Electron-purple?style=flat-square" alt="Electron"/>
  <img src="https://img.shields.io/badge/LLM-llama.cpp-green?style=flat-square" alt="llama.cpp"/>
  <img src="https://img.shields.io/badge/license-CC%20BY--NC%204.0-red?style=flat-square" alt="CC BY-NC 4.0"/>
</p>

---

## What is MATRIXON?

MATRIXON Agentic Browser is an Electron-based web browser with a built-in AI assistant that runs **entirely on your machine**. It uses [llama.cpp](https://github.com/ggerganov/llama.cpp) (`llama-server`) to run GGUF language models locally — no internet required for inference, no API keys, no cloud.

### Key Features

- **Local LLM** — runs any GGUF model (default: `Llama-3.2-1B-Instruct-q4_k_m.gguf`)
- **AgentPanel** — sidebar AI assistant with tool-use: web search, page reading, URL navigation
- **AI Chat** — full-page chat interface with multi-turn conversations, file attachments, LaTeX rendering
- **AI Search** — search the web and get AI-summarized answers from your local model
- **Tab management** — groups, omnibox, keyboard shortcuts
- **Password manager** — local encrypted vault with autofill
- **Privacy first** — all data stays on your device
- **Themeable** — light/dark/system, localized (EN/RU)

---

## Screenshots

<p align="center">
  <img src="screen1.jpg" alt="Start Page" width="48%"/>
  <img src="screen2.jpg" alt="AgentPanel sidebar" width="48%"/>
</p>
<p align="center">
  <img src="screen3.jpg" alt="AI Chat" width="48%"/>
  <img src="screen4.png" alt="Settings" width="48%"/>
</p>

---

## Quick Start

### Prerequisites

- **Node.js** 18+ (for building)
- **Windows 10/11 x64** (primary target; macOS/Linux via Electron possible but untested)

> The default model `Llama-3.2-1B-Instruct-q4_k_m.gguf` is included in the repository (`app/LLM/`), so no extra downloads are needed to get started.

### Installation

```bash
# Clone the repo
git clone https://github.com/YOUR_USERNAME/matrixon-agentic-browser.git
cd matrixon-agentic-browser/app

# Install dependencies
npm install

# Download llama-server binary (Windows x64, one-time)
npm run vendor:llama
```

### Model

The model `Llama-3.2-1B-Instruct-q4_k_m.gguf` is already in `app/LLM/` — it works out of the box after cloning. To use a different model, see [Changing the LLM Model](#changing-the-llm-model) below.

### Run in Development

```bash
cd app
npm run dev
```

The browser launches, `llama-server` starts automatically with your model, and you're ready.

### Build for Production

```bash
cd app
npm run build
```

The installer/portable build appears in `app/dist-electron/`.

---

## Changing the LLM Model

MATRIXON supports **any GGUF model** compatible with llama.cpp. To switch models:

1. **Download a new GGUF** from HuggingFace or another source
2. **Place it in `app/LLM/`** (or a subfolder)
3. **Restart the browser**

### Model Selection Priority

The system picks a model in this order:
1. File with `Llama-3.2-1B-Instruct` in the name (case-insensitive)
2. First `.gguf` file alphabetically

To force a specific model, simply keep only that file in `app/LLM/`.

### Recommended Models

| Model | Size | RAM Required | Quality |
|-------|------|-------------|---------|
| `Llama-3.2-1B-Instruct-q4_k_m` | ~0.8 GB | 2 GB | Basic, fast |
| `Qwen2.5-3B-Instruct-q4_k_m` | ~2 GB | 4 GB | Better tool-use |
| `Llama-3.1-8B-Instruct-q4_k_m` | ~4.7 GB | 8 GB | High quality |
| `Gemma-2-9B-Instruct-q4_k_m` | ~5.4 GB | 10 GB | Excellent |

> **Note:** For reliable tool-calling (open URLs, web search), models with 3B+ parameters work much better.

### Custom Model Priority

To change which model gets priority, edit `app/electron/localLlmStarter.cjs` — the `pickGguf()` function:

```javascript
function pickGguf(app) {
  const all = allGgufs(app)
  if (all.length === 0) return null
  const base = (p) => path.basename(p)
  // Change this regex to match your preferred model name
  const preferred = all.find((p) => /YourModel/i.test(base(p)))
  if (preferred) return preferred
  return all[0]
}
```

---

## Architecture

```
matrixon-agentic-browser/
├── app/
│   ├── electron/          # Main process (Electron)
│   │   ├── main.cjs              # App entry, IPC handlers
│   │   ├── localLlmStarter.cjs   # llama-server lifecycle
│   │   ├── agentTools.cjs        # Agent tool registry
│   │   ├── searchOrchestrator.cjs# Web research pipeline
│   │   ├── tabManager.cjs        # Tab/BrowserView management
│   │   ├── ai-chat.html          # Full-page AI chat
│   │   └── start-page.html       # New tab page
│   ├── src/               # Renderer (React + Vite)
│   │   ├── shell/                 # Browser shell UI
│   │   ├── i18n/                  # Internationalization
│   │   └── settingsStorage.ts     # Settings persistence
│   ├── LLM/               # Place GGUF models here
│   ├── vendor/llama/      # llama-server binary (auto-downloaded)
│   └── package.json
├── banner.png
└── README.md
```

### How the AI Works

1. On launch, `localLlmStarter.cjs` finds the best `.gguf` in `LLM/`
2. It spawns `llama-server` on `127.0.0.1:24080` with that model
3. The renderer (AgentPanel / AI Chat) talks to it via OpenAI-compatible `/v1/chat/completions`
4. The agent loop in `agentLoop.ts` handles tool-calling (search, open URL, read page)
5. Everything stays local — no external API calls for inference

---

## Configuration

### Search Engine

In Settings, you can configure:
- **Primary search**: DuckDuckGo (default), Brave Search, Google
- **Brave/Google API keys** (optional, for better results)

### Preferences File

Located at `%APPDATA%/matrixon-agentic-browser/preferences.json`:

```json
{
  "theme": "dark",
  "locale": "ru",
  "agentOpen": false,
  "agentAiSearch": true,
  "agentSearchPrimary": "duckduckgo"
}
```

---

## Development

```bash
# Start dev server with hot-reload
npm run dev

# Type-check
npm run typecheck

# Lint
npm run lint

# Build Windows installer
npm run build
```

### GPU Acceleration

By default, `llama-server` runs on CPU. For GPU:

1. Download a CUDA/Vulkan build of `llama-server` from [ggml-org/llama.cpp releases](https://github.com/ggerganov/llama.cpp/releases)
2. Replace `app/vendor/llama/llama-server.exe` with the GPU build
3. Restart — inference will use your GPU

---

## Contributing

Contributions welcome! Areas where help is appreciated:

- macOS / Linux support
- GPU auto-detection
- More agent tools
- UI/UX improvements
- Translations

---

## License

This project is licensed under **CC BY-NC 4.0** (Creative Commons Attribution-NonCommercial 4.0 International).

You are free to use, modify, and share this software for **non-commercial purposes only**. Commercial use is strictly prohibited without prior written permission from the author.

See [LICENSE](LICENSE) for full terms.

---

<p align="center">
  <sub>Made with for private, local-first AI browsing.</sub>
</p>
