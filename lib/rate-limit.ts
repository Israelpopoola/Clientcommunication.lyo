import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { NextRequest, NextResponse } from 'next/server';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

const strict   = new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(5,  '60 s'), prefix: 'rl:strict' });
const standard = new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(30, '60 s'), prefix: 'rl:standard' });
const ai       = new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(10, '60 s'), prefix: 'rl:ai' });

function getIp(req: NextRequest): string {
  // On Vercel the first entry in x-forwarded-for is the real client IP
  const xff = req.headers.get('x-forwarded-for');
  return xff ? xff.split(',')[0].trim() : '127.0.0.1';
}

async function limit(limiter: Ratelimit, req: NextRequest): Promise<NextResponse | null> {
  try {
    const { success } = await limiter.limit(getIp(req));
    return success ? null : NextResponse.json({ success: false, error: 'Too many requests' }, { status: 429 });
  } catch {
    // Redis unavailable — fail open so users are not locked out
    return null;
  }
}

export const rateLimitStrict   = (req: NextRequest) => limit(strict,   req);
export const rateLimitStandard = (req: NextRequest) => limit(standard, req);
export const rateLimitAI       = (req: NextRequest) => limit(ai,       req);
