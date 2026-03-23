import { RateLimiterMemory } from 'rate-limiter-flexible';
import { NextRequest, NextResponse } from 'next/server';

const strict   = new RateLimiterMemory({ points: 5,  duration: 60 });
const standard = new RateLimiterMemory({ points: 30, duration: 60 });
const ai       = new RateLimiterMemory({ points: 10, duration: 60 });

function getIp(req: NextRequest): string {
  return req.headers.get('x-forwarded-for') ?? '127.0.0.1';
}

async function limit(limiter: RateLimiterMemory, req: NextRequest): Promise<NextResponse | null> {
  try {
    await limiter.consume(getIp(req));
    return null;
  } catch {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }
}

export const rateLimitStrict   = (req: NextRequest) => limit(strict,   req);
export const rateLimitStandard = (req: NextRequest) => limit(standard, req);
export const rateLimitAI       = (req: NextRequest) => limit(ai,       req);
