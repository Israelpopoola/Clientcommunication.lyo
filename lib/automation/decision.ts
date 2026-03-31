/**
 * lib/automation/decision.ts
 *
 * Automation Decision Engine
 *
 * This is the core orchestrator of the entire AI pipeline. Given a client
 * message, it:
 *   1. Searches the knowledge base (Q&A + documents)
 *   2. Generates an AI response via the configured provider
 *   3. Scores confidence
 *   4. Checks for flagged keywords
 *   5. Decides: auto-send | hold for approval | escalate to firm
 *
 * This module is the single source of truth for automation logic.
 * All thresholds and behaviours are config-driven.
 */

import { supabaseAdmin } from '@/lib/supabase/admin';
import { getProvider, type AIMessage } from '@/lib/ai/index';
import { calculateConfidence } from '@/lib/ai/confidence';
import { searchKnowledgeBase } from '@/lib/automation/search';
import type {
  Firm,
  FlagKeyword,
  AIGenerationResult,
  AutomationDecision,
  SearchResult,
} from '@/types';

// ---- Tunable RAG / chunking constants ---------------------

/** Number of vector-similar chunks to retrieve per query */
const RAG_MATCH_COUNT = 5;
/** Minimum cosine similarity for a chunk to be included (0–1) */
const RAG_THRESHOLD = 0.7;
/** Target chunk size in tokens (~4 chars per token → ~2000 chars) */
const CHUNK_SIZE = 500;
/** Overlap between adjacent chunks in tokens (~200 chars) */
const CHUNK_OVERLAP = 50;

// ---- Keyword Flagging -------------------------------------

/**
 * Loads active flag keywords for the firm.
 * Results are cached per request (not persisted — firm can update in real time).
 */
async function loadFlagKeywords(firmId: string): Promise<FlagKeyword[]> {
  const { data, error } = await supabaseAdmin
    .from('flag_keywords')
    .select('*')
    .eq('firm_id', firmId)
    .eq('is_active', true);

  if (error || !data) return [];
  return data;
}

/**
 * Checks if a message text contains any flagged keywords.
 * Case-insensitive. Returns the first matched keyword or null.
 */
function checkKeywordFlags(
  text: string,
  keywords: FlagKeyword[]
): { flagged: boolean; reason: string | null; severity: string | null } {
  const lowerText = text.toLowerCase();

  for (const kw of keywords) {
    if (lowerText.includes(kw.keyword.toLowerCase())) {
      return {
        flagged: true,
        reason: `Keyword match: "${kw.keyword}" (${kw.severity})`,
        severity: kw.severity,
      };
    }
  }

  return { flagged: false, reason: null, severity: null };
}

// ---- Conversation History ---------------------------------

/**
 * Fetches the recent message history for a conversation and
 * formats it into the AIMessage format for the LLM context window.
 *
 * @param conversationId - Conversation to load history for
 * @param limit - Max messages to include (default: 10 pairs)
 */
async function getConversationHistory(
  conversationId: string,
  limit: number = 10
): Promise<AIMessage[]> {
  const { data, error } = await supabaseAdmin
    .from('messages')
    .select('sender_type, content, edited_content')
    .eq('conversation_id', conversationId)
    .in('status', ['sent', 'edited_sent'])
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error || !data) return [];

  // Reverse to chronological order, then map to AIMessage format
  return data
    .reverse()
    .map((msg: any) => ({
      role: msg.sender_type === 'client' ? 'user' : 'assistant',
      content: msg.edited_content ?? msg.content,
    }));
}

// ---- Main Pipeline ----------------------------------------

export interface RunPipelineOptions {
  firmId: string;
  conversationId: string;
  clientMessage: string;
  firm: Firm;
}

/**
 * Runs the full AI automation pipeline for a client message.
 *
 * Steps:
 *   1. Load keyword list and conversation history in parallel
 *   2. Search Q&A and document knowledge base
 *   3. Generate AI response with retrieved context
 *   4. Score confidence
 *   5. Check keyword flags against both the client message AND AI response
 *   6. Apply decision logic based on firm settings
 *
 * @returns AutomationDecision with full AI result and send/escalate decision
 */
export async function runAutomationPipeline(
  options: RunPipelineOptions
): Promise<AutomationDecision> {
  const { firmId, conversationId, clientMessage, firm } = options;

  // ── Step 1: Parallel setup ────────────────────────────────
  const [keywords, history] = await Promise.all([
    loadFlagKeywords(firmId),
    getConversationHistory(conversationId),
  ]);

  // ── Step 2: Keyword check on incoming client message ──────
  const inboundFlag = checkKeywordFlags(clientMessage, keywords);
  const hasCriticalInbound =
    inboundFlag.flagged &&
    (inboundFlag.severity === 'critical' || inboundFlag.severity === 'high');

  // ── Step 3: Search knowledge base (full-text + RAG vector) ─
  const searchResults: SearchResult[] = await searchKnowledgeBase(firmId, clientMessage, {
    ragMatchCount: RAG_MATCH_COUNT,
    ragThreshold: RAG_THRESHOLD,
    firmName: firm.name,
  });

  const topResult = searchResults[0] ?? null;
  const sourceType = topResult
    ? topResult.type === 'preset_qa'
      ? 'preset_qa'
      : 'document'
    : 'llm_generated';
  const sourceId = topResult?.sourceId ?? null;

  // ── Step 3b: Fetch extracted document text for this conversation ──
  let documentContext: string | undefined;
  try {
    const { data: docs } = await supabaseAdmin
      .from('client_documents')
      .select('file_name, extracted_text, created_at')
      .eq('conversation_id', conversationId)
      .not('extracted_text', 'is', null)
      .order('created_at', { ascending: false })
      .limit(3); // cap at 3 most recent docs

    if (docs && docs.length > 0) {
      documentContext = docs
        .map((d: any) => `--- ${d.file_name} ---\n${d.extracted_text?.slice(0, 4000) ?? ''}`)
        .join('\n\n');
    }
  } catch {
    // Non-blocking — if this fails, Leo just responds without document context
  }

  // ── Step 4: Generate AI response ──────────────────────────
  const provider = getProvider();

  const firmContext = searchResults.length > 0
    ? `Firm: ${firm.name}
You handle client inquiries on behalf of this professional firm.
Always be professional, accurate, and helpful.
If a question is outside the provided knowledge base, say so clearly and offer to have a team member follow up.`.trim()
    : `Firm: ${firm.name}
You handle client inquiries on behalf of this professional firm.
Always be professional, accurate, and helpful.
Answer using your general knowledge of tax, accounting, and financial topics.
If you genuinely cannot answer a question, acknowledge it briefly and offer to have a team member follow up.`.trim();

  let aiContent = '';
  let promptTokens = 0;
  let completionTokens = 0;

  try {
    const providerResult = await provider.generate({
      userMessage: clientMessage,
      firmContext,
      firmName: firm.name,
      searchResults,
      history,
      documentContext,
    });

    aiContent = providerResult.content;
    promptTokens = providerResult.promptTokens;
    completionTokens = providerResult.completionTokens;
  } catch (err) {
    console.error('[pipeline] AI generation failed:', err);
    // Graceful degradation: generate a fallback response
    aiContent =
      'Thank you for your message. A member of our team will review your enquiry and respond shortly.';
    // Force escalation on AI failure
    const fallbackResult: AIGenerationResult = {
      content: aiContent,
      confidenceScore: 0,
      sourceType: 'llm_generated',
      sourceId: null,
      promptTokens: 0,
      completionTokens: 0,
      flagged: true,
      flagReason: 'AI generation failed — requires manual review',
    };
    return {
      shouldAutoSend: false,
      requiresApproval: false,
      requiresEscalation: true,
      approvalDeadline: null,
      aiResult: fallbackResult,
    };
  }

  // ── Step 5: Confidence score ───────────────────────────────
  const confidenceScore = calculateConfidence(clientMessage, aiContent, searchResults);

  // ── Step 6: Keyword check on AI response ──────────────────
  const outboundFlag = checkKeywordFlags(aiContent, keywords);
  const isFlagged = inboundFlag.flagged || outboundFlag.flagged;
  const flagReason = inboundFlag.reason ?? outboundFlag.reason ?? null;

  const aiResult: AIGenerationResult = {
    content: aiContent,
    confidenceScore,
    sourceType: sourceType as any,
    sourceId,
    promptTokens,
    completionTokens,
    flagged: isFlagged,
    flagReason,
  };

  // ── Step 7: Decision logic ─────────────────────────────────
  const aboveThreshold = confidenceScore >= firm.confidence_threshold;
  const hasCriticalFlag = hasCriticalInbound || outboundFlag.severity === 'critical';

  // ESCALATE if:
  // - Confidence below threshold, OR
  // - Critical/high inbound keyword, OR
  // - Any flag AND firm has hasCriticalFlag check
  const requiresEscalation =
    !aboveThreshold || hasCriticalFlag || (isFlagged && !aboveThreshold);

  if (requiresEscalation) {
    return {
      shouldAutoSend: false,
      requiresApproval: false,
      requiresEscalation: true,
      approvalDeadline: null,
      aiResult,
    };
  }

  // APPROVAL WINDOW if firm has approval_mode enabled
  if (firm.approval_mode && firm.auto_send_enabled) {
    const approvalDeadline = new Date(
      Date.now() + firm.approval_window_secs * 1000
    );
    return {
      shouldAutoSend: false,
      requiresApproval: true,
      requiresEscalation: false,
      approvalDeadline,
      aiResult,
    };
  }

  // AUTO-SEND
  return {
    shouldAutoSend: firm.auto_send_enabled,
    requiresApproval: false,
    requiresEscalation: false,
    approvalDeadline: null,
    aiResult,
  };
}

// ---- Approval Window Handler ------------------------------

/**
 * Processes a message that is in the approval window.
 * Should be called by a scheduled job (e.g., Vercel cron) or
 * triggered by a webhook when the approval deadline passes.
 *
 * If the message is still in 'pending_approval' status after the deadline,
 * it is auto-sent.
 *
 * @param messageId - The pending message to process
 */
export async function processApprovalDeadline(messageId: string): Promise<void> {
  const { data: message, error } = await supabaseAdmin
    .from('messages')
    .select('*')
    .eq('id', messageId)
    .eq('status', 'pending_approval')
    .single();

  if (error || !message) {
    // Already approved, rejected, or sent — nothing to do
    return;
  }

  const deadline = new Date(message.approval_deadline);
  if (new Date() < deadline) {
    // Not yet expired
    return;
  }

  // Auto-send: mark as sent
  await supabaseAdmin
    .from('messages')
    .update({ status: 'sent', updated_at: new Date().toISOString() })
    .eq('id', messageId);

  // Update conversation counters
  await supabaseAdmin.rpc('increment_ai_handled_count', {
    p_conversation_id: message.conversation_id,
  });
}
