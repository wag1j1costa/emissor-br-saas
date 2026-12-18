import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createSession,
  handleApiError,
  registerUserAndWorkspace,
  setSessionCookie,
} from '@/lib/auth/session';
import { ensureBasePlans } from '@/scripts/seed';

const RegisterSchema = z.object({
  name: z.string().min(2, 'Informe seu nome completo.'),
  email: z.string().email('Informe um e-mail válido.'),
  password: z.string().min(8, 'A senha deve ter no mínimo 8 caracteres.'),
  orgName: z.string().min(2, 'Informe o nome da sua empresa ou consultório.'),
  activityProfile: z.enum(['servicos', 'comercio', 'misto', 'saude']).optional(),
});

export async function POST(req: NextRequest) {
  try {
    await ensureBasePlans();
    const body = RegisterSchema.parse(await req.json());
    const created = await registerUserAndWorkspace(body);
    const session = await createSession({
      userId: created.userId,
      activeOrgId: created.orgId,
      ipAddress: req.headers.get('x-forwarded-for') || '127.0.0.1',
      userAgent: req.headers.get('user-agent') || 'browser',
    });
    await setSessionCookie(session.rawToken, session.expiresAt);

    return NextResponse.json(
      {
        ok: true,
        userId: created.userId,
        orgId: created.orgId,
        emailVerificationNote: 'E-mail de verificação simulado localmente (não envia e-mail real em dev).',
        verifyTokenPreview: process.env.NODE_ENV !== 'production' ? created.verifyToken : undefined,
      },
      { status: 201 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
