import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '../../../lib/utils/auth';
import { calculateFirmMetrics } from '../../../lib/utils/metrics';

export async function GET(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  const { searchParams } = new URL(request.url);
  const period = (searchParams.get('period') ?? 'month') as any;

  if (!['day', 'week', 'month', 'all'].includes(period)) {
    return NextResponse.json({ success: false, error: 'period must be day | week | month | all' }, { status: 400 });
  }

  try {
    const metrics = await calculateFirmMetrics(ctx.firmId, period);
    return NextResponse.json({ success: true, data: { ...metrics, automationRatePct: `${(metrics.automationRate * 100).toFixed(1)}%`, timeSavedDisplay: metrics.estimatedTimeSavedMins >= 60 ? `${(metrics.estimatedTimeSavedMins / 60).toFixed(1)} hours` : `${metrics.estimatedTimeSavedMins} minutes` } });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
