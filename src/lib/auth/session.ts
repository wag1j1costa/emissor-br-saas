import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { withSystemContext, type TenantContext } from '@/lib/db';
import {
  hashPassword,
  newId,
  randomToken,
  sha256Hex,
  verifyPassword,
} from '@/lib/security/crypto';
import { can, hasClinicalPrivilege, type Permission, type Role } from '@/lib/auth/rbac';

export const SESSION_COOKIE_NAME = 'emissor_br_session';
const SESSION_TTL_HOURS = 24 * 7;

export interface AuthSessionContext {
  sessionId: string;
  user: {
    id: string;
    email: string;
    name: string;
    emailVerified: boolean;
    mfaEnabled: boolean;
    mfaVerified: boolean;
    isPlatformAdmin: boolean;
  };
  org: {
    id: string;
    name: string;
    slug: string;
    activityProfile: string;
    healthModuleEnabled: boolean;
    trainingMode: boolean;
    onboardingCompleted: boolean;
    isDemoSandbox: boolean;
  };
  membership: {
    id: string;
    role: Role;
    clinicalAccessGranted: boolean;
  };
  tenant: TenantContext;
}

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 401,
    public readonly code: string = 'UNAUTHORIZED',
  ) {
    super(message);
  }
}

export async function createSession(params: {
  userId: string;
  activeOrgId: string | null;
  ipAddress?: string;
  userAgent?: string;
  mfaVerified?: boolean;
}): Promise<{ rawToken: string; sessionId: string; expiresAt: Date }> {
  const rawToken = randomToken(32);
  const tokenHash = sha256Hex(rawToken);
  const sessionId = newId('sess');
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000);

  await withSystemContext(async (db) => {
    await db.query(
      `INSERT INTO sessions (id, user_id, active_org_id, token_hash, mfa_verified, ip_address, user_agent, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        sessionId,
        params.userId,
        params.activeOrgId,
        tokenHash,
        params.mfaVerified ?? false,
        params.ipAddress ?? '127.0.0.1',
        params.userAgent ?? 'unknown',
        expiresAt.toISOString(),
      ],
    );
  });

  return { rawToken, sessionId, expiresAt };
}

export async function setSessionCookie(rawToken: string, expiresAt: Date): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}

export async function getSessionFromToken(rawToken: string | undefined | null): Promise<AuthSessionContext | null> {
  if (!rawToken) return null;
  const tokenHash = sha256Hex(rawToken);

  return withSystemContext(async (db) => {
    const sessRes = await db.query<{
      session_id: string;
      user_id: string;
      active_org_id: string | null;
      mfa_verified: boolean;
      expires_at: string;
      revoked_at: string | null;
      email: string;
      name: string;
      email_verified: boolean;
      mfa_enabled: boolean;
      is_platform_admin: boolean;
    }>(
      `SELECT s.id AS session_id, s.user_id, s.active_org_id, s.mfa_verified, s.expires_at, s.revoked_at,
              u.email, u.name, u.email_verified, u.mfa_enabled, u.is_platform_admin
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1`,
      [tokenHash],
    );

    if (sessRes.rows.length === 0) return null;
    const row = sessRes.rows[0];
    if (row.revoked_at || new Date(row.expires_at).getTime() <= Date.now()) {
      return null;
    }

    // Resolve active organization & membership
    const memRes = await db.query<{
      membership_id: string;
      org_id: string;
      role: Role;
      clinical_access_granted: boolean;
      org_name: string;
      org_slug: string;
      activity_profile: string;
      health_module_enabled: boolean;
      training_mode: boolean;
      onboarding_completed: boolean;
      is_demo_sandbox: boolean;
    }>(
      `SELECT m.id AS membership_id, m.org_id, m.role, m.clinical_access_granted,
              o.name AS org_name, o.slug AS org_slug, o.activity_profile,
              o.health_module_enabled, o.training_mode, o.onboarding_completed, o.is_demo_sandbox
       FROM memberships m
       JOIN organizations o ON o.id = m.org_id
       WHERE m.user_id = $1 AND m.status = 'active'
       ORDER BY CASE WHEN m.org_id = $2 THEN 0 ELSE 1 END, m.created_at ASC
       LIMIT 1`,
      [row.user_id, row.active_org_id ?? ''],
    );

    if (memRes.rows.length === 0) return null;
    const m = memRes.rows[0];

    const hasClinical = hasClinicalPrivilege(m.role, m.clinical_access_granted);

    return {
      sessionId: row.session_id,
      user: {
        id: row.user_id,
        email: row.email,
        name: row.name,
        emailVerified: row.email_verified,
        mfaEnabled: row.mfa_enabled,
        mfaVerified: row.mfa_verified,
        isPlatformAdmin: row.is_platform_admin,
      },
      org: {
        id: m.org_id,
        name: m.org_name,
        slug: m.org_slug,
        activityProfile: m.activity_profile,
        healthModuleEnabled: m.health_module_enabled,
        trainingMode: m.training_mode,
        onboardingCompleted: m.onboarding_completed,
        isDemoSandbox: m.is_demo_sandbox,
      },
      membership: {
        id: m.membership_id,
        role: m.role,
        clinicalAccessGranted: m.clinical_access_granted,
      },
      tenant: {
        orgId: m.org_id,
        userId: row.user_id,
        hasClinicalAccess: hasClinical,
      },
    };
  });
}

export async function getCurrentSession(): Promise<AuthSessionContext | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  return getSessionFromToken(token);
}

export async function requireSession(permission?: Permission): Promise<AuthSessionContext> {
  const ctx = await getCurrentSession();
  if (!ctx) {
    throw new AuthError('Sessão expirada ou não autenticada. Faça login novamente.', 401, 'SESSION_EXPIRED');
  }
  if (
    permission &&
    !can(ctx.membership.role, ctx.membership.clinicalAccessGranted, permission, ctx.user.isPlatformAdmin)
  ) {
    throw new AuthError(
      `Permissão insuficiente (${permission}) para o perfil ${ctx.membership.role}.`,
      403,
      'FORBIDDEN',
    );
  }
  return ctx;
}

export async function registerUserAndWorkspace(params: {
  name: string;
  email: string;
  password: string;
  orgName: string;
  activityProfile?: string;
}): Promise<{ userId: string; orgId: string; verifyToken: string }> {
  const email = params.email.trim().toLowerCase();
  const userId = newId('usr');
  const orgId = newId('org');
  const memId = newId('mem');
  const verifyToken = randomToken(24);
  const slugBase = params.orgName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  const slug = `${slugBase || 'empresa'}-${userId.slice(-6)}`;
  const profile = params.activityProfile || 'servicos';
  const healthEnabled = profile === 'saude';

  await withSystemContext(async (db) => {
    const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      throw new AuthError('Já existe uma conta cadastrada com este e-mail.', 409, 'EMAIL_EXISTS');
    }

    await db.query(
      `INSERT INTO users (id, email, name, password_hash, email_verified, email_verify_token)
       VALUES ($1, $2, $3, $4, FALSE, $5)`,
      [userId, email, params.name.trim(), hashPassword(params.password), verifyToken],
    );

    await db.query(
      `INSERT INTO organizations (id, name, slug, activity_profile, health_module_enabled, onboarding_completed)
       VALUES ($1, $2, $3, $4, $5, FALSE)`,
      [orgId, params.orgName.trim(), slug, profile, healthEnabled],
    );

    // Define org_id na sessão local para defesa em profundidade com RLS
    await db.query("SELECT set_config('app.current_org_id', $1, true)", [orgId]);

    // Proprietário NÃO recebe acesso clínico automático (clinical_access_granted = FALSE)
    await db.query(
      `INSERT INTO memberships (id, org_id, user_id, role, clinical_access_granted, status)
       VALUES ($1, $2, $3, 'owner', FALSE, 'active')`,
      [memId, orgId, userId],
    );

    // Ensure default plans exist and attach trial subscription
    const planRes = await db.query<{ id: string }>(
      "SELECT id FROM subscription_plans WHERE code = 'starter' LIMIT 1",
    );
    if (planRes.rows.length > 0) {
      const trialEnd = new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString();
      await db.query(
        `INSERT INTO org_subscriptions (id, org_id, plan_id, status, trial_ends_at, current_period_end, document_recovery_allowed)
         VALUES ($1, $2, $3, 'trialing', $4, $4, TRUE)`,
        [newId('sub'), orgId, planRes.rows[0].id, trialEnd],
      );
    }

    // Default LGPD processing records for the new workspace
    await db.query(
      `INSERT INTO lgpd_processing_records (id, org_id, data_category, purpose, legal_basis, retention_years, retention_lock_reason)
       VALUES
         ($1, $2, 'Documentos Fiscais (NFS-e/NF-e/NFC-e)', 'Cumprimento de obrigação tributária e guarda fiscal', 'Cumprimento de obrigação legal (Art. 7º, II, LGPD / CTN)', 5, 'Obrigação legal de guarda fiscal mínima de 5 anos'),
         ($3, $2, 'Cadastro de Clientes e Financeiro', 'Execução de contrato, faturamento e cobrança', 'Execução de contrato (Art. 7º, V, LGPD)', 5, 'Prescrição civil e prestação de contas')`,
      [newId('lgpd'), orgId, newId('lgpd')],
    );

    await db.query(
      `INSERT INTO audit_logs (id, org_id, user_id, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, $3, 'ORG_CREATED', 'organization', $2, $4)`,
      [newId('aud'), orgId, userId, JSON.stringify({ profile })],
    );
  });

  return { userId, orgId, verifyToken };
}

export async function authenticateUser(email: string, password: string) {
  const cleanEmail = email.trim().toLowerCase();
  return withSystemContext(async (db) => {
    const res = await db.query<{
      id: string;
      email: string;
      name: string;
      password_hash: string;
      mfa_enabled: boolean;
    }>('SELECT id, email, name, password_hash, mfa_enabled FROM users WHERE email = $1', [cleanEmail]);

    if (res.rows.length === 0) {
      throw new AuthError('E-mail ou senha inválidos.', 401, 'INVALID_CREDENTIALS');
    }
    const user = res.rows[0];
    if (!verifyPassword(password, user.password_hash)) {
      throw new AuthError('E-mail ou senha inválidos.', 401, 'INVALID_CREDENTIALS');
    }

    const orgRes = await db.query<{ org_id: string }>(
      "SELECT org_id FROM memberships WHERE user_id = $1 AND status = 'active' ORDER BY created_at ASC LIMIT 1",
      [user.id],
    );
    return {
      userId: user.id,
      email: user.email,
      name: user.name,
      mfaEnabled: user.mfa_enabled,
      defaultOrgId: orgRes.rows[0]?.org_id ?? null,
    };
  });
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof AuthError) {
    return NextResponse.json({ error: err.message, code: err.code }, { status: err.statusCode });
  }
  const message = err instanceof Error ? err.message : 'Erro interno inesperado.';
  if (process.env.NODE_ENV !== 'test') {
    console.error('[EmissorBR API Error]', message);
  }
  const status = message.includes('não encontrad') ? 404 : message.includes('negado') ? 403 : 400;
  return NextResponse.json({ error: message }, { status });
}
