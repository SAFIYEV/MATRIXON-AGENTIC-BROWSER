export type ToolDef = {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: {
      type: 'object'
      properties: Record<string, { type: string; description: string }>
      required: string[]
    }
  }
}

export const AGENT_TOOLS: ToolDef[] = [
  {
    type: 'function',
    function: {
      name: 'open_url',
      description:
        'Open a URL in the browser IMMEDIATELY. Use this FIRST when the user asks to open a website, radio, service, etc. Do NOT search before opening if the URL is well-known (e.g. youtube.com, spotify.com, google.com).',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'Full URL (https://...)' },
        },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'web_search',
      description:
        'Search the internet. Only use when you genuinely do not know the answer or need current information. Do NOT use for opening well-known sites.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search query' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_page',
      description:
        'Read text of the currently open browser tab. Use when user says "this page", "this site", "analyze this".',
      parameters: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fetch_url',
      description:
        'Fetch and read a web page by URL without opening it. Use to read content of a specific URL.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'URL to fetch' },
        },
        required: ['url'],
      },
    },
  },
]
