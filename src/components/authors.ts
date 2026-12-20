// ponytail: an agent is recognised by its author name. Upgrade when the server
// records the writing principal (owner, owner-agent, shared) on each note.
const AGENT_NAME = /(^|[^a-z])(claude|codex|chatgpt|gpt|gemini|copilot|cursor|hermes|llama|mistral|deepseek|grok|agent|assistant|bot|ai)([^a-z]|$)/i

export function isAgentAuthor(name: string): boolean {
  return AGENT_NAME.test(name)
}
