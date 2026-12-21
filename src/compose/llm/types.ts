/** Chat message sent to the LLM. */
export interface LlmMessage {
    role: 'system' | 'user' | 'assistant';
    content: string;
}

/** `select`: modules (spec 011 step 1); `params`: settings of one run (step 2); `layout`: the report program. */
export type LlmStep = 'select' | 'params' | 'layout';

/** One LLM call (contracts/compose.md). */
export interface LlmRequest {
    step: LlmStep;
    messages: LlmMessage[];
    maxOutputTokens: number;
    /** Module of a `params` request (spec 011): for logs and simulated LLMs. */
    module?: string;
    /** Structured output for the select and params steps. */
    jsonSchema?: object;
    timeoutMs: number;
}

export type LlmErrorKind = 'network' | 'http' | 'timeout' | 'empty' | 'credit';

export type LlmResult =
    | {
          ok: true;
          content: string;
          model: string;
          inputTokens: number;
          outputTokens: number;
          cost?: number;
          /** Why the model stopped (e.g. `stop`, `length`), when the provider says (spec 006, real runs). */
          finishReason?: string;
          /** Output tokens spent on reasoning, when the provider says. */
          reasoningTokens?: number;
          /** Why the primary model did not answer, when the fallback model did (009 real runs). */
          primaryError?: string;
      }
    | {
          ok: false;
          errorKind: LlmErrorKind;
          message: string;
          finishReason?: string;
          reasoningTokens?: number;
          primaryError?: string;
      };

/** The only way the composer reaches an LLM: injected, so tests use a fake (FR-026). */
export interface LlmClient {
    complete(request: LlmRequest): Promise<LlmResult>;
}
