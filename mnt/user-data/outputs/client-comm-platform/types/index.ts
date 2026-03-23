// ============================================================
// Platform-wide TypeScript Types
// Keep in sync with Supabase schema (001_initial_schema.sql)
// ============================================================

// ---- Enums ------------------------------------------------

export type UserRole = 'client' | 'firm_user';

export type ConversationStatus =
  | 'active'
  | 'pending_review'
  | 'taken_over'
  | 'resolved';

export type MessageSender = 'client' | 'ai' | 'firm_user';

export type MessageStatus =
  | 'pending_approval'
  | 'sent'
  | 'rejected'
  | 'edited_sent';

export type KeywordSeverity = 'low' | 'medium' | 'high' | 'critical';

export type SourceType = 'preset_qa' | 'document' | 'llm_generated';

// ---- Database Row Types -----------------------------------

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  firm_id: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface Firm {
  id: string;
  name: string;
  slug: string;
  confidence_threshold: number;
  approval_mode: boolean;
  approval_window_secs: number;
  auto_send_enabled: boolean;
  avg_manual_response_mins: number;
  created_at: string;
  updated_at: string;
}

export interface Conversation {
  id: string;
  firm_id: string;
  client_id: string;
  status: ConversationStatus;
  subject: string | null;
  escalated_to: string[];
  escalated_at: string | null;
  taken_over_by: string | null;
  taken_over_at: string | null;
  message_count: number;
  ai_handled_count: number;
  firm_handled_count: number;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string | null;
  sender_type: MessageSender;
  content: string;
  confidence_score: number | null;
  is_flagged: boolean;
  flag_reason: string | null;
  source_type: SourceType | null;
  source_id: string | null;
  status: MessageStatus;
  approval_deadline: string | null;
  approved_by: string | null;
  approved_at: string | null;
  edited_content: string | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  created_at: string;
  updated_at: string;
}

export interface PresetQA {
  id: string;
  firm_id: string;
  question: string;
  answer: string;
  category: string | null;
  tags: string[];
  is_active: boolean;
  use_count: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Document {
  id: string;
  firm_id: string;
  name: string;
  file_path: string;
  file_type: string;
  file_size_bytes: number | null;
  extracted_text: string | null;
  chunk_count: number;
  is_active: boolean;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentChunk {
  id: string;
  document_id: string;
  firm_id: string;
  chunk_index: number;
  content: string;
  char_start: number | null;
  char_end: number | null;
  created_at: string;
}

export interface FlagKeyword {
  id: string;
  firm_id: string;
  keyword: string;
  severity: KeywordSeverity;
  description: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ---- AI / Automation Types --------------------------------

/** Result from searching Q&A or documents */
export interface SearchResult {
  type: 'preset_qa' | 'document_chunk';
  id: string;
  content: string;
  similarity: number; // 0-1 relevance score
  sourceId: string;   // QA id or document id
}

/** Raw AI generation output before decision logic */
export interface AIGenerationResult {
  content: string;
  confidenceScore: number;   // 0.0 – 1.0
  sourceType: SourceType;
  sourceId: string | null;
  promptTokens: number;
  completionTokens: number;
  flagged: boolean;
  flagReason: string | null;
}

/** Result of the full automation decision pipeline */
export interface AutomationDecision {
  shouldAutoSend: boolean;
  requiresApproval: boolean;     // in approval window
  requiresEscalation: boolean;   // below threshold or critical keyword
  approvalDeadline: Date | null;
  aiResult: AIGenerationResult;
}

// ---- API Response Types -----------------------------------

export interface ApiSuccess<T = unknown> {
  success: true;
  data: T;
}

export interface ApiError {
  success: false;
  error: string;
  code?: string;
}

export type ApiResponse<T = unknown> = ApiSuccess<T> | ApiError;

// ---- Metrics Types ----------------------------------------

export interface FirmMetrics {
  period: 'day' | 'week' | 'month' | 'all';
  totalConversations: number;
  resolvedConversations: number;
  automationRate: number;          // 0-1 (percent of conversations fully AI-handled)
  escalationRate: number;          // 0-1
  avgConfidenceScore: number;
  totalMessagesSent: number;
  aiMessagesSent: number;
  firmMessagesSent: number;
  flaggedMessages: number;
  estimatedTimeSavedMins: number;  // aiMessagesSent × avg_manual_response_mins
  topFlagReasons: { reason: string; count: number }[];
}
