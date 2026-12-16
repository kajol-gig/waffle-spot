import crypto from 'crypto';

const COOKIE_NAME = 'nk_waffles_owner_session';

function getSigningSecret(): string {
    return process.env.OWNER_SECRET || process.env.SUPABASE_SECRET_KEY || 'nk-waffles-fallback-secret';
}

export function createOwnerToken(): string {
    const payload = Buffer.from(
        JSON.stringify({ role: 'owner', exp: Date.now() + 1000 * 60 * 60 * 12 })
    ).toString('base64url');
    const sig = crypto
        .createHmac('sha256', getSigningSecret())
        .update(payload)
        .digest('base64url');
    return `${payload}.${sig}`;
}

export function verifyOwnerToken(token?: string | null): boolean {
    if (!token || !token.includes('.')) return false;
    const [payload, sig] = token.split('.');
    const expectedSig = crypto
        .createHmac('sha256', getSigningSecret())
        .update(payload)
        .digest('base64url');
    if (sig.length !== expectedSig.length) return false;
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return false;
    try {
        const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        return parsed.role === 'owner' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
    } catch {
        return false;
    }
}

export function normalizeIndianPhone(raw: string): string | null {
    const digits = String(raw || '').replace(/\D/g, '');
    const tenDigit = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
    return /^[6-9]\d{9}$/.test(tenDigit) ? tenDigit : null;
}

export function getOwnerCookieName(): string {
    return COOKIE_NAME;
}