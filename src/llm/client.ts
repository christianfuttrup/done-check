// A thin, provider-abstracted LLM client. v1 targets Anthropic (Claude); the
// interface keeps the rest of the code provider-agnostic so other backends can
// be added later without touching call sites.

import Anthropic from '@anthropic-ai/sdk';

export interface StructuredRequest {
  system: string;
  user: string;
  /** Name of the tool the model must call. */
  toolName: string;
  /** Human description of the tool, to steer the model. */
  toolDescription: string;
  /** JSON Schema for the tool input; the returned object conforms to it. */
  schema: Record<string, unknown>;
  maxTokens?: number;
}

export interface LlmClient {
  /** Force a single structured (tool-call) response and return its input. */
  structured<T>(req: StructuredRequest): Promise<T>;
}

export function createClient(apiKey: string, model: string): LlmClient {
  const anthropic = new Anthropic({ apiKey });

  return {
    async structured<T>(req: StructuredRequest): Promise<T> {
      const response = await anthropic.messages.create({
        model,
        max_tokens: req.maxTokens ?? 2048,
        temperature: 0,
        system: req.system,
        tools: [
          {
            name: req.toolName,
            description: req.toolDescription,
            input_schema: req.schema as Anthropic.Tool.InputSchema,
          },
        ],
        tool_choice: { type: 'tool', name: req.toolName },
        messages: [{ role: 'user', content: req.user }],
      });

      const toolUse = response.content.find(
        (block): block is Anthropic.ToolUseBlock => block.type === 'tool_use',
      );
      if (!toolUse) {
        throw new Error('LLM did not return a tool_use block as required.');
      }
      return toolUse.input as T;
    },
  };
}
