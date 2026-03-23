/**
 * app/api/metrics/route.ts
 *
 * GET /api/metrics?period=month
 *
 * Returns automation metrics for the firm dashboard:
 *   - Automation Rate
 *   - Time Saved Estimate
 *   - Message stats
 *   - Escalation rate
 *   - Flag breakdown
 *
 * Query params:
 *   period: 'day' | 'week' | 'month' | 'all' (default: 'month')
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { calculateFirmMetrics } from '@/lib/utils/metrics';
import type { FirmMetrics } from '@/types';

export async function GET(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  const { searchParams } = new URL(request.url);
  const period = (searchParams.get('period') ?? 'month') as FirmMetrics['period'];

  if (!['day', 'week', 'month', 'all'].includes(period)) {
    return NextResponse.json(
      { success: false, error: 'period must be day | week | month | all' },
      { status: 400 }
    );
  }

  try {
    const metrics = await calculateFirmMetrics(ctx.firmId, period);

    return NextResponse.json({
      success: true,
      data: {
        ...metrics,
        // Human-readable formatting for display
        automationRatePct: `${(metrics.automationRate * 100).toFixed(1)}%`,
        escalationRatePct: `${(metrics.escalationRate * 100).toFixed(1)}%`,
        timeSavedDisplay:
          metrics.estimatedTimeSavedMins >= 60
            ? `${(metrics.estimatedTimeSavedMins / 60).toFixed(1)} hours`
            : `${metrics.estimatedTimeSavedMins} minutes`,
      },
    });
  } catch (err: any) {
    console.error('[GET /api/metrics]', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
