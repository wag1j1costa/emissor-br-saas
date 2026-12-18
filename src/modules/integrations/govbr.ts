import crypto from 'crypto';
import { isDemoModeEnabled } from '@/lib/env';

export const GOVBR_PKCE_COOKIE = 'emissor_govbr_pkce';

export type GovBrEnvironment = 'staging' | 'production' | 'dev_simulator';
export type GovBrTrustLevel = 'bronze' | 'prata' | 'ouro';

export interface GovBrConfig {
  enabled: boolean;
  mode: GovBrEnvironment;
  authorizeUrl: string;
  tokenUrl: string;
  jwksUrl: string;
  trustLevelBaseUrl: string;
  clientId: string;
  redirectUri: string;
  reasonIfDisabled?: string;
}

export function getGovBrConfig(): GovBrConfig {
  const appUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
  const redirectUri = `${appUrl}/api/auth/govbr/callback`;
  const envEnabled = process.env.ENABLE_GOVBR_OIDC === 'true';
  const clientId = process.env.GOVBR_CLIENT_ID || '';
  const clientSecret = process.env.GOVBR_CLIENT_SECRET || '';
  const targetEnv = process.env.GOVBR_ENVIRONMENT === 'production' ? 'production' : 'staging';

  if (envEnabled && clientId && clientSecret) {
    const host =
      targetEnv === 'production' ? 'https://sso.acesso.gov.br' : 'https://sso.staging.acesso.gov.br';
    const apiHost =
      targetEnv === 'production' ? 'https://api.acesso.gov.br' : 'https://api.staging.acesso.gov.br';
    return {
      enabled: true,
      mode: targetEnv,
      authorizeUrl: `${host}/authorize`,
      tokenUrl: `${host}/token`,
      jwksUrl: `${host}/jwk`,
      trustLevelBaseUrl: `${apiHost}/confiabilidades/v3/contas`,
      clientId,
      redirectUri,
    };
  }

  // Em dev/demo permite testar o fluxo completo OIDC PKCE via simulador determinístico local
  if (isDemoModeEnabled()) {
    return {
      enabled: true,
      mode: 'dev_simulator',
      authorizeUrl: `${appUrl}/api/auth/govbr/callback`,
      tokenUrl: 'https://sso.staging.acesso.gov.br/token (SIMULADOR DEV)',
      jwksUrl: 'https://sso.staging.acesso.gov.br/jwk (SIMULADOR DEV)',
      trustLevelBaseUrl: 'https://api.staging.acesso.gov.br/confiabilidades/v3/contas',
      clientId: 'emissorbr-dev-oidc-sim',
      redirectUri,
    };
  }

  return {
    enabled: false,
    mode: targetEnv,
    authorizeUrl: 'https://sso.acesso.gov.br/authorize',
    tokenUrl: 'https://sso.acesso.gov.br/token',
    jwksUrl: 'https://sso.acesso.gov.br/jwk',
    trustLevelBaseUrl: 'https://api.acesso.gov.br/confiabilidades/v3/contas',
    clientId: '',
    redirectUri,
    reasonIfDisabled:
      'Login Único gov.br é restrito pela legislação (Decreto nº 8.936/2019 e Portarias SGD/MGI) a órgãos públicos e entidades autorizadas com domínio oficial. Configure ENABLE_GOVBR_OIDC=true + GOVBR_CLIENT_ID/SECRET apenas se sua entidade for elegível.',
  };
}

/**
 * Gera par PKCE RFC 7636 (code_verifier 64 chars + code_challenge S256) exigido pelo Acesso gov.br.
 */
export function createPkcePair(): { codeVerifier: string; codeChallenge: string; state: string; nonce: string } {
  const codeVerifier = crypto.randomBytes(48).toString('base64url'); // 64 chars (requisito gov.br: 43..128)
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const state = crypto.randomBytes(24).toString('base64url');
  const nonce = crypto.randomBytes(24).toString('base64url');
  return { codeVerifier, codeChallenge, state, nonce };
}

export function buildGovBrAuthorizeUrl(params: {
  config: GovBrConfig;
  state: string;
  nonce: string;
  codeChallenge: string;
  simProfile?: 'tecnico' | 'saude';
}): string {
  const url = new URL(params.config.authorizeUrl);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', params.config.clientId);
  url.searchParams.set('scope', 'openid email profile govbr_confiabilidades');
  url.searchParams.set('redirect_uri', params.config.redirectUri);
  url.searchParams.set('state', params.state);
  url.searchParams.set('nonce', params.nonce);
  url.searchParams.set('code_challenge', params.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  if (params.config.mode === 'dev_simulator') {
    url.searchParams.set('code', `SIM_GOVBR_CODE_${params.simProfile || 'tecnico'}`);
    url.searchParams.set('sim', '1');
  }
  return url.toString();
}

export function verifyPkceS256(codeVerifier: string, expectedChallenge: string): boolean {
  const actual = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const a = Buffer.from(actual, 'utf8');
  const b = Buffer.from(expectedChallenge, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Troca o authorization code no endpoint oficial /token do Acesso gov.br (staging/produção).
 * Nunca converte erro real em sucesso simulado.
 */
export async function exchangeGovBrCodeForIdentity(params: {
  config: GovBrConfig;
  code: string;
  codeVerifier: string;
}): Promise<{ cpf: string; name: string; email: string; trustLevel: GovBrTrustLevel; isSimulated: boolean }> {
  if (params.config.mode === 'dev_simulator') {
    if (!isDemoModeEnabled()) {
      throw new Error('Simulador gov.br desabilitado em produção.');
    }
    const isSaude = params.code.includes('saude');
    return isSaude
      ? {
          cpf: '52998224725',
          name: 'Dra. Marina Costa (gov.br Ouro SIMULADO)',
          email: 'dra.marina@demo.emissor.local',
          trustLevel: 'ouro',
          isSimulated: true,
        }
      : {
          cpf: '11144477735',
          name: 'Carlos Silva (gov.br Prata SIMULADO)',
          email: 'tecnico@demo.emissor.local',
          trustLevel: 'prata',
          isSimulated: true,
        };
  }

  const clientSecret = process.env.GOVBR_CLIENT_SECRET || '';
  const basicAuth = Buffer.from(`${params.config.clientId}:${clientSecret}`).toString('base64');
  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    code: params.code,
    redirect_uri: params.config.redirectUri,
    code_verifier: params.codeVerifier,
  });

  const tokenRes = await fetch(params.config.tokenUrl, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });

  if (!tokenRes.ok) {
    throw new Error(`Falha na troca de token gov.br (HTTP ${tokenRes.status}).`);
  }

  const tokenData = (await tokenRes.json()) as { id_token?: string; access_token?: string };
  if (!tokenData.id_token) {
    throw new Error('Resposta do gov.br sem id_token OIDC.');
  }

  // Decodifica payload do ID Token (em produção completa, validar assinatura RS256 via JWKS em config.jwksUrl)
  const parts = tokenData.id_token.split('.');
  if (parts.length !== 3) throw new Error('Formato de id_token inválido.');
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
    sub?: string;
    name?: string;
    email?: string;
  };

  return {
    cpf: String(payload.sub || ''),
    name: String(payload.name || 'Cidadão gov.br'),
    email: String(payload.email || ''),
    trustLevel: 'prata',
    isSimulated: false,
  };
}
