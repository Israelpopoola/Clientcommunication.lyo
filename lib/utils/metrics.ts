/**
 * lib/utils/metrics.ts
 *
 * Metrics calculation for the firm dashboard.
 *
 * Calculates:
 *   - Automation Rate: % of conversations handled fully by AI
 *   - Time Saved Estimator: AI messages × avg manual response time
 *   - Chat stats, escalation rates, flag counts, top flag reasons
 */

import { supabaseAdmin } from '@/lib/supabase/admin';
import type { FirmMetrics } from '@/types';

// ---- Date Range Helper ------------------------------------

function getPeriodStart(period: FirmMetrics['period']): Date | null {
  const now = new Date();
  switch (period) {
    case 'day':
      return new Date(now.getTime() - 24 * 60 * 60 * 1000);
    case 'week':
      return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    case 'month':
      return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    case 'all':
    default:
      return null;
  }
}

// ---- Main Metrics Function --------------------------------

/**
 * Calculates comprehensive metrics for a firm over a given period.
 *
 * All queries are run in parallel for performance.
 *
 * @param firmId - The firm to calculate metrics for
 * @param period - Time window: 'day' | 'week' | 'month' | 'all'
 */
export async function calculateFirmMetrics(
  firmId: string,
  period: FirmMetrics['period'] = 'month'
): Promise<FirmMetrics> {
  const periodStart = getPeriodStart(period);

  // Build date filter string for Supabase queries
  const dateFilter = periodStart ? periodStart.toISOString() : null;

  // ── Run all queries in parallel ───────────────────────────
  const [convQuery, msgQuery, flagMsgQuery, firmQuery] = await Promise.all([
    // 1. Conversation stats
    (async () => {
      let q = supabaseAdmin
        .from('conversations')
        .select(
          'id, status, ai_handled_count, firm_handled_count, message_count, resolved_at'
        )
        .eq('firm_id', firmId);
      if (dateFilter) q = q.gte('created_at', dateFilter);
      return q;
    })(),

    // 2. Message stats
    (async () => {
      let q = supabaseAdmin
        .from('messages')
        .select('id, sender_type, status, confidence_score, is_flagged, flag_reason')
        .eq(
          'conversation_id',
          // Subquery via RPC not supported inline — filter by firm via join
          // Use a view or RPC for production; here we use a workaround
          supabaseAdmin
            .from('conversations')
            .select('id')
            .eq('firm_id', firmId) as any
        );
      if (dateFilter) q = q.gte('created_at', dateFilter);
      return q;
    })(),

    // 3. Flagged messages
    (async () => {
      // Use RPC for firm-scoped flagged message query
      return supabaseAdmin.rpc('get_firm_flagged_messages', {
        p_firm_id: firmId,
        p_since: dateFilter,
      });
    })(),

    // 4. Firm settings (for time estimator)
    supabaseAdmin
      .from('firms')
      .select('avg_manual_response_mins')
      .eq('id', firmId)
      .single(),
  ]);

  // ── Process conversation data ─────────────────────────────
  const conversations = convQuery.data ?? [];
  const totalConversations = conversations.length;

  const resolvedConversations = conversations.filter(
    (c: any) => c.status === 'resolved'
  ).length;

  // Automation rate: conversations where firm_handled_count = 0 (only AI replied)
  const fullyAutomated = conversations.filter(
    (c: any) => c.ai_handled_count > 0 && c.firm_handled_count === 0
  ).length;

  const automationRate =
    totalConversations > 0 ? fullyAutomated / totalConversations : 0;

  const escalatedCount = conversations.filter(
    (c: any) => c.status === 'taken_over' || c.firm_handled_count > 0
  ).length;

  const escalationRate =
    totalConversations > 0 ? escalatedCount / totalConversations : 0;

  // ── Process message data ──────────────────────────────────
  // For firm-scoped message queries, use a better approach
  const { data: messagesData } = await supabaseAdmin.rpc(
    'get_firm_message_stats',
    { p_firm_id: firmId, p_since: dateFilter }
  );

  const msgStats = messagesData ?? {
    total_messages: 0,
    ai_messages: 0,
    firm_messages: 0,
    avg_confidence: 0,
    flagged_count: 0,
  };

  // ── Time saved estimator ──────────────────────────────────
  const avgMins = firmQuery.data?.avg_manual_response_mins ?? 5;
  const estimatedTimeSavedMins = msgStats.ai_messages * avgMins;

  // ── Flag reasons breakdown ────────────────────────────────
  const flaggedMessages = flagMsgQuery.data ?? [];
  const flagReasonCounts: Record<string, number> = {};

  flaggedMessages.forEach((msg: any) => {
    if (msg.flag_reason) {
      const reason = msg.flag_reason.substring(0, 50); // Truncate for display
      flagReasonCounts[reason] = (flagReasonCounts[reason] ?? 0) + 1;
    }
  });

  const topFlagReasons = Object.entries(flagReasonCounts)
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  return {
    period,
    totalConversations,
    resolvedConversations,
    automationRate: Math.round(automationRate * 10000) / 10000,
    escalationRate: Math.round(escalationRate * 10000) / 10000,
    avgConfidenceScore:
      Math.round((msgStats.avg_confidence ?? 0) * 10000) / 10000,
    totalMessagesSent: msgStats.total_messages,
    aiMessagesSent: msgStats.ai_messages,
    firmMessagesSent: msgStats.firm_messages,
    flaggedMessages: msgStats.flagged_count,
    estimatedTimeSavedMins,
    topFlagReasons,
  };
}
