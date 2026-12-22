// The panel <-> worker contract, declared once for both sides.
export type Prompt = { id: string; title: string; text: string; createdAt: number }
export type Target = { id: string; title: string }
export type InsertResult =
  | { status: 'inserted'; title: string }
  | { status: 'choose'; targets: Target[] }
  | { status: 'no-terminal' }

declare module 'orca' {
  interface PluginRequests {
    'prompts.list': { output: Prompt[] }
    'prompts.save': { input: { id?: string; title: string; text: string }; output: Prompt }
    'prompts.delete': { input: { id: string }; output: null }
    'prompts.copy': { input: { id: string }; output: null }
    /** Where an insert would go now; for `orca plugin dev request`. */
    'prompts.targets': { output: Target[] }
    /** Types the prompt, without Enter, into the visible terminal, or into `terminalId`. */
    'prompts.insert': { input: { id: string; terminalId?: string }; output: InsertResult }
  }
}
