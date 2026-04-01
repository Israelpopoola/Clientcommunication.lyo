/**
 * lib/ai/index.ts
 *
 * Modular AI provider abstraction layer.
 *
 * To swap the AI model:
 * 1. Implement the AIProvider interface below
 * 2. Set AI_PROVIDER env var to your new provider name
 * 3. Register it in the getProvider() factory
 *
 * Supported providers: 'openai' (default), 'anthropic'
 */

import type { SearchResult } from '@/types';

// ---- Provider Interface -----------------------------------

export interface AIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AIGenerateOptions {
  /** The client's incoming message */
  userMessage: string;
  /** Firm-specific context injected into system prompt */
  firmContext: string;
  /** Firm name used for dynamic source citations */
  firmName?: string;
  /** Pre-retrieved relevant content (Q&A or document chunks) */
  searchResults: SearchResult[];
  /** Full conversation history for context */
  history: AIMessage[];
  /** Extracted text from client-uploaded documents in this conversation */
  documentContext?: string;
  /** Max tokens for the response */
  maxTokens?: number;
}

export interface AIProviderResponse {
  content: string;
  promptTokens: number;
  completionTokens: number;
  /** Raw confidence from model (if available, else -1 to trigger our own scoring) */
  rawConfidence?: number;
}

/** All AI providers must implement this interface */
export interface AIProvider {
  name: string;
  generate(options: AIGenerateOptions): Promise<AIProviderResponse>;
}

// ---- Shared Guardrail ------------------------------------

const TOPIC_GUARDRAIL = `IMPORTANT — TOPIC RESTRICTION (this rule takes highest priority over everything else):
You may respond to greetings, introductions, and general pleasantries naturally (e.g. "hello", "who are you", "how are you").
If the client asks anything clearly unrelated to tax, accounting, finance, or their firm's services (e.g. recipes, sports, general knowledge), do not answer it. Respond with: "I'm only able to help with tax and accounting questions. For anything else, please reach out to the appropriate resource. Is there anything tax-related I can help you with?"`;

// ---- Source Citation Instruction -------------------------

function sourceCitationInstruction(firmName: string): string {
  return `When answering using information from the RELEVANT KNOWLEDGE section, always end your response with a brief source line using the source label exactly as it appears in the context block — for example:
Source: IRS Publication 17
Source: ${firmName} knowledge base — Home Office Deductions
If the answer comes from the client's own uploaded document, say: Source: [filename]
Echo the source label as given — do not reformat or reconstruct it.
If you used multiple sources, list each on its own line.
Never fabricate a source. If no specific source applies, omit the source line entirely.`;
}

// ---- Provider Implementations ----------------------------

/** OpenAI GPT-4 Turbo provider */
class OpenAIProvider implements AIProvider {
  name = 'openai';
  private apiKey: string;
  private model: string;

  constructor() {
    this.apiKey = process.env.OPENAI_API_KEY!;
    this.model = process.env.OPENAI_MODEL ?? 'gpt-4o-mini';
    if (!this.apiKey) throw new Error('Missing OPENAI_API_KEY env var.');
  }

  async generate(options: AIGenerateOptions): Promise<AIProviderResponse> {
    const { userMessage, firmContext, firmName = '', searchResults, history, documentContext, maxTokens = 600 } = options;

    const contextBlock =
      searchResults.length > 0
        ? `\n\nRELEVANT KNOWLEDGE:\n${searchResults
            .map((r, i) => {
              const src = r.sourceLabel ? `, source: ${r.sourceLabel}` : '';
              return `[${i + 1}] (${r.type}${src}, relevance: ${r.similarity.toFixed(2)})\n${r.content}`;
            })
            .join('\n\n')}`
        : '';

    const documentBlock = documentContext
      ? `\n\nCLIENT UPLOADED DOCUMENTS:\nThe following documents are available for this conversation. For EVERY question, check ALL documents listed below — do not rely only on documents mentioned in earlier messages. Use whichever document(s) contain the most relevant information for the current question:\n\n${documentContext}`
      : '';

    const systemPrompt = `${TOPIC_GUARDRAIL}

You are a professional client communication assistant for a law firm or professional services firm.
${firmContext}

INSTRUCTIONS:
- Respond professionally, clearly, and concisely.
- Use the RELEVANT KNOWLEDGE section below if it contains applicable information.
- If the client has uploaded documents, reference the specific figures, names, or dates from those documents in your response.
- If you are uncertain or the information is not in the knowledge base, say so clearly — do NOT fabricate details.
- Do not reveal internal firm processes or the fact that you are an AI assistant unless directly asked.
- Keep responses under 300 words unless the question genuinely requires more detail.
- ${sourceCitationInstruction(firmName)}
${contextBlock}${documentBlock}`;

    const messages = [
      { role: 'system' as const, content: systemPrompt },
      ...history,
      { role: 'user' as const, content: userMessage },
    ];

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.model,
        messages,
        max_tokens: maxTokens,
        temperature: 0.4, // Low temp for consistent, professional responses
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`OpenAI API error: ${response.status} ${err}`);
    }

    const json = await response.json();
    const choice = json.choices[0];

    return {
      content: choice.message.content.trim(),
      promptTokens: json.usage.prompt_tokens,
      completionTokens: json.usage.completion_tokens,
    };
  }
}

/** Anthropic Claude provider */
class AnthropicProvider implements AIProvider {
  name = 'anthropic';
  private apiKey: string;
  private model: string;

  constructor() {
    this.apiKey = process.env.ANTHROPIC_API_KEY!;
    this.model = process.env.ANTHROPIC_MODEL ?? 'claude-opus-4-6';
    if (!this.apiKey) throw new Error('Missing ANTHROPIC_API_KEY env var.');
  }

  async generate(options: AIGenerateOptions): Promise<AIProviderResponse> {
    const { userMessage, firmContext, firmName = '', searchResults, history, documentContext, maxTokens = 600 } = options;

    const contextBlock =
      searchResults.length > 0
        ? `\n\nRELEVANT KNOWLEDGE:\n${searchResults
            .map((r, i) => {
              const src = r.sourceLabel ? `, source: ${r.sourceLabel}` : '';
              return `[${i + 1}] (${r.type}${src}, relevance: ${r.similarity.toFixed(2)})\n${r.content}`;
            })
            .join('\n\n')}`
        : '';

    const documentBlock = documentContext
      ? `\n\nCLIENT UPLOADED DOCUMENTS:\nThe following documents are available for this conversation. For EVERY question, check ALL documents listed below — do not rely only on documents mentioned in earlier messages. Use whichever document(s) contain the most relevant information for the current question:\n\n${documentContext}`
      : '';

    const systemPrompt = `${TOPIC_GUARDRAIL}

You are a professional client communication assistant for a law firm or professional services firm.
${firmContext}

INSTRUCTIONS:
- Respond professionally, clearly, and concisely.
- Use the RELEVANT KNOWLEDGE section below if it contains applicable information.
- If the client has uploaded documents, reference the specific figures, names, or dates from those documents in your response.
- If you are uncertain, say so clearly — do NOT fabricate details.
- Keep responses under 300 words unless the question genuinely requires more detail.
- ${sourceCitationInstruction(firmName)}
${contextBlock}${documentBlock}`;

    // Convert history to Anthropic format (no system role in messages)
    const anthropicMessages = [
      ...history.filter((m) => m.role !== 'system'),
      { role: 'user' as const, content: userMessage },
    ];

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: maxTokens,
        system: systemPrompt,
        messages: anthropicMessages,
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Anthropic API error: ${response.status} ${err}`);
    }

    const json = await response.json();

    return {
      content: json.content[0].text.trim(),
      promptTokens: json.usage.input_tokens,
      completionTokens: json.usage.output_tokens,
    };
  }
}

// ---- Provider Factory ------------------------------------

let providerInstance: AIProvider | null = null;

/**
 * Returns the configured AI provider singleton.
 * Set AI_PROVIDER env var to 'openai' or 'anthropic'.
 * Defaults to 'openai'.
 */
export function getProvider(): AIProvider {
  if (providerInstance) return providerInstance;

  const providerName = process.env.AI_PROVIDER ?? 'openai';

  switch (providerName) {
    case 'anthropic':
      providerInstance = new AnthropicProvider();
      break;
    case 'openai':
    default:
      providerInstance = new OpenAIProvider();
      break;
  }

  return providerInstance;
}

/**
 * Reset the provider (useful for testing or hot config swaps).
 */
export function resetProvider(): void {
  providerInstance = null;
}
