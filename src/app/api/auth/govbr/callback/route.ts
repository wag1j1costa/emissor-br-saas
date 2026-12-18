import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  exchangeGovBrCodeForIdentity,
  getGovBrConfig,
  GOVBR_PKCE_COOKIE,
  verifyPkceS256,
} from '@/modules/integrations/govbr';
import { decryptVaultSecret } from '@/lib/security/crypto';
import { createSession, setSessionCookie } from '@/lib/auth/session';
import { withSystemContext } from '@/lib/db';
import { isDemoModeEnabled } from '@/lib/env';
import { seedDatabase } from '@/scripts/seed';

export async function GET(req: NextRequest) {
  const config = getGovBrConfig();
  const appUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');

  if (!config.enabled) {
    return NextResponse.redirect(`${appUrl}/login?govbr_error=disabled`);
  }

  const url = new URL(req.url);
  const code = url.searchParams.get('code') || '';
  const state = url.searchParams.get('state') || '';

  const store = await cookies();
  const rawCookie = store.get(GOVBR_PKCE_COOKIE)?.value;
  store.set(GOVBR_PKCE_COOKIE, '', { path: '/', maxAge: 0 });

  if (!rawCookie || !code || !state) {
    return NextResponse.redirect(`${appUrl}/login?govbr_error=invalid_state`);
  }

  try {
    const saved = JSON.parse(decryptVaultSecret(rawCookie)) as {
      state: string;
      codeVerifier: string;
      codeChallenge: string;
    };
    if (saved.state !== state || !verifyPkceS256(saved.codeVerifier, saved.codeChallenge)) {
      return NextResponse.redirect(`${appUrl}/login?govbr_error=pkce_mismatch`);
    }

    if (isDemoModeEnabled()) {
      await seedDatabase();
    }

    const identity = await exchangeGovBrCodeForIdentity({
      config,
      code,
      codeVerifier: saved.codeVerifier,
    });

    const userRow = await withSystemContext(async (db) => {
      const uRes = await db.query<{ id: string }>(
        'SELECT id FROM users WHERE email = $1',
        [identity.email.toLowerCase()],
      );
      if (uRes.rows.length === 0) return null;
      const orgRes = await db.query<{ org_id: string }>(
        "SELECT org_id FROM memberships WHERE user_id = $1 AND status = 'active' ORDER BY created_at ASC LIMIT 1",
        [uRes.rows[0].id],
      );
      return { userId: uRes.rows[0].id, orgId: orgRes.rows[0]?.org_id ?? null };
    });

    if (!userRow) {
      return NextResponse.redirect(`${appUrl}/login?govbr_error=account_not_linked`);
    }

    const session = await createSession({
      userId: userRow.userId,
      activeOrgId: userRow.orgId,
      ipAddress: req.headers.get('x-forwarded-for') || '127.0.0.1',
      userAgent: `govbr-oidc(${identity.trustLevel})`,
    });
    await setSessionCookie(session.rawToken, session.expiresAt);

    return NextResponse.redirect(`${appUrl}/`);
  } catch {
    return NextResponse.redirect(`${appUrl}/login?govbr_error=exchange_failed`);
  }
}
