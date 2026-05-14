export type AppSettings = {
  baseUrl: string
  model: string
  systemPrompt: string
  temperature: number
}

const KEYS = {
  baseUrl: 'lb_base_url',
  model: 'lb_model',
  systemPrompt: 'lb_system',
  temperature: 'lb_temperature',
} as const

const DEFAULTS: AppSettings = {
  baseUrl: 'http://127.0.0.1:24080/v1',
  model: 'Llama-3.2-1B-Instruct-q4_k_m',
  systemPrompt:
    'You are MATRIXON AI, a fast assistant in MATRIXON Agentic Browser. You have tools: open_url, web_search, read_page, fetch_url. IMPORTANT: When the user asks to open a site/radio/service and you know the URL, call open_url IMMEDIATELY — do NOT search first. Only use web_search when you genuinely need information. Answer in the user\'s language. Be concise. For math use LaTeX ($inline$ or $$block$$).',
  temperature: 0.6,
}

export function loadSettings(): AppSettings {
  if (typeof localStorage === 'undefined') return { ...DEFAULTS }
  const baseUrl = localStorage.getItem(KEYS.baseUrl) ?? DEFAULTS.baseUrl
  const model = localStorage.getItem(KEYS.model) ?? DEFAULTS.model
  const systemPrompt = localStorage.getItem(KEYS.systemPrompt) ?? DEFAULTS.systemPrompt
  const t = localStorage.getItem(KEYS.temperature)
  const temperature = t === null ? DEFAULTS.temperature : Number.parseFloat(t)
  return {
    baseUrl,
    model,
    systemPrompt,
    temperature: Number.isFinite(temperature) ? temperature : DEFAULTS.temperature,
  }
}

export function saveSettings(s: AppSettings): void {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(KEYS.baseUrl, s.baseUrl.trim())
  localStorage.setItem(KEYS.model, s.model.trim())
  localStorage.setItem(KEYS.systemPrompt, s.systemPrompt)
  localStorage.setItem(KEYS.temperature, String(s.temperature))
}
