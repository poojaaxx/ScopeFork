import { NextResponse } from 'next/server';
import { z } from 'zod';
import { analyzeRequest } from '@/lib/analyze';
import { retryAfterSeconds } from '@/lib/retry';
export const runtime = 'nodejs';
export const maxDuration = 120;
const input = z.object({ request: z.string().trim().min(1).max(12000) }).strict();
const headers = { 'Cache-Control': 'no-store' };
export async function POST(req: Request) {
  try {
    if (Number(req.headers.get('content-length') || 0) > 64000) return NextResponse.json({ error: 'Request too large. Use up to 12,000 characters.' }, { status: 413, headers });
    const body = await req.text();
    if (body.length > 64000) return NextResponse.json({ error: 'Request too large.' }, { status: 413, headers });
    let parsed;
    try { parsed = input.safeParse(JSON.parse(body)); } catch { return NextResponse.json({ error: 'Send a valid JSON request.' }, { status: 400, headers }); }
    if (!parsed.success) return NextResponse.json({ error: 'Paste a request between 1 and 12,000 characters.' }, { status: 400, headers });
    if (!process.env.GROQ_API_KEY || !process.env.GROQ_MODEL?.trim()) return NextResponse.json({ error: 'Live analysis is not configured. Set GROQ_API_KEY and GROQ_MODEL in .env.local and restart the server. You can explore the labelled workshop preview meanwhile.' }, { status: 503, headers });
    return NextResponse.json(await analyzeRequest(parsed.data.request), { headers });
  } catch (error) {
    // Never log request text, replies, SDK errors, or provider payloads.
    const providerError = typeof error === 'object' && error !== null ? error as { status?: unknown; code?: unknown; type?: unknown; headers?: Headers } : {};
    if (providerError.status === 429 && (providerError.code === 'insufficient_quota' || providerError.code === 'credit_balance_exhausted' || providerError.type === 'insufficient_quota')) {
      return NextResponse.json({ code: 'MODEL_QUOTA_EXHAUSTED', error: 'Live analysis is blocked: the configured model account has no available API credit or quota. Check the provider account’s billing or quota, then retry. Your request is still here.' }, { status: 503, headers });
    }
    if (providerError.status === 401 || providerError.status === 403) {
      return NextResponse.json({ code: 'MODEL_ACCESS_DENIED', error: 'Live analysis is blocked: Groq denied access. Check GROQ_API_KEY, GROQ_MODEL and model access in the local server configuration, then restart the server. Your request is still here.' }, { status: 503, headers });
    }
    if (providerError.status === 429) {
      const delay = retryAfterSeconds(providerError.headers?.get?.('retry-after') ?? null);
      return NextResponse.json({ code: 'MODEL_RATE_LIMITED', retryAfterSeconds: delay, error: `Groq is temporarily rate limiting requests. Wait ${delay} seconds before retrying. Your request is still here.` }, { status: 429, headers: { ...headers, 'Retry-After': String(delay) } });
    }
    return NextResponse.json({ error: 'The model could not return a verified draft. Your request is still here. Please retry.' }, { status: 502, headers });
  }
}
