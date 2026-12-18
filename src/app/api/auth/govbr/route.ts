import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  buildGovBrAuthorizeUrl,
  createPkcePair,
  getGovBrConfig,
  GOVBR_PKCE_COOKIE,
} from '@/modules/integrations/govbr';
import { encryptVaultSecret } from '@/lib/security/crypto';

export async function GET(req: NextRequest) {
  const config = getGovBrConfig();
  if (!config.enabled) {
    return NextResponse.json(
      {
        error: config.reasonIfDisabled || 'Integração gov.br não habilitada neste ambiente.',
        viabilityDoc: '/docs/govbr-viabilidade.md',
      },
      { status: 503 },
    );
  }

  const profileParam = new URL(req.url).searchParams.get('profile');
  const simProfile = profileParam === 'saude' ? 'saude' : 'tecnico';
  const pkce = createPkcePair();

  const store = await cookies();
  store.set(
    GOVBR_PKCE_COOKIE,
    encryptVaultSecret(
      JSON.stringify({
        state: pkce.state,
        nonce: pkce.nonce,
        codeVerifier: pkce.codeVerifier,
        codeChallenge: pkce.codeChallenge,
        createdAt: Date.now(),
      }),
    ),
    {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 300,
    },
  );

  const authorizeUrl = buildGovBrAuthorizeUrl({
    config,
    state: pkce.state,
    nonce: pkce.nonce,
    codeChallenge: pkce.codeChallenge,
    simProfile,
  });

  return NextResponse.redirect(authorizeUrl);
}
