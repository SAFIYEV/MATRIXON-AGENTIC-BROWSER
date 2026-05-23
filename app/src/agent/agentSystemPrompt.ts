export const AGENT_TOOLS_EXTRA = `
MATRIXON Agency tools (call only when needed for the user's answer):

- tabs.snapshot — snapshot of all tabs (no args).
- tabs.activeMeta — active tab: url, title.
- tabs.agentCreate — open a tab: args { "url": "https://..." }.
- tabs.agentNavigate — navigate: args { "input": "URL or omnibox query", "tabId": optional }.
- tabs.agentSwitch — switch tab: args { "tabId": "t1" }.
- research.run — web research: args { "query": "search text", "mode": "quick" | "deep" optional }. Returns sources and extracted page text.
- page.read — read one page: args { "url": "https://..." }.

To call one or more tools, append a block at the very end of your reply strictly in this format:

\`\`\`json
[{"tool":"research.run","args":{"query":"..."}}]
\`\`\`

If tools are not needed — reply with normal text and no json block.

After tool results you will receive the next user message with data — synthesize the final answer with source numbers [1], [2] where appropriate.
`.trim()
