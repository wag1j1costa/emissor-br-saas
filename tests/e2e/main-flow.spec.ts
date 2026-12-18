import { test, expect } from '@playwright/test';

test.describe('Cenário 8 — Landing Page, Fluxo Principal Desktop & Mobile, PDF, Erro e Sessão Expirada', () => {
  test('exibe Landing Page pública com calculadoras ao vivo e documentação, redireciona rota protegida, emite NFS-e 4 etapas e baixa PDF real', async ({
    page,
    isMobile,
  }) => {
    // 1. Landing Page pública em "/" sem exigir login
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Emita sua primeira nota para um CNPJ/i })).toBeVisible();

    // Testa calculadora MEI 2026 ao vivo diretamente na Landing Page
    await page.getByRole('button', { name: /Calcular agora/i }).click();
    await expect(page.getByText('R$ 86.05').first()).toBeVisible();

    // Testa aba de documentação gov.br na Landing Page
    await page.getByRole('button', { name: /Viabilidade & Integração gov\.br/i }).click();
    await expect(page.getByText(/Decreto nº 8\.936\/2019/i).first()).toBeVisible();

    // 2. Rota protegida (/notas) sem sessão -> redireciona para /login
    await page.goto('/notas');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText('SIMULAÇÃO — SEM VALOR FISCAL OU CLÍNICO')).toBeVisible();

    // 3. Testa erro de login inválido
    await page.fill('#auth-email', 'tecnico@demo.emissor.local');
    await page.fill('#auth-password', 'SenhaErrada!');
    await page.getByRole('button', { name: 'Entrar no EmissorBR' }).click();
    await expect(page.getByText(/E-mail ou senha inválidos/i)).toBeVisible({ timeout: 10000 });

    // 4. Login válido com conta demo do Técnico MEI
    await page.fill('#auth-password', 'Demo@1234');
    await page.getByRole('button', { name: 'Entrar no EmissorBR' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: /Início/i })).toBeVisible();

    // Verifica que menu Saúde NÃO aparece para perfil técnico (menu adaptável!)
    if (isMobile) {
      await page.getByRole('button', { name: 'Abrir menu' }).click();
      await expect(page.getByRole('link', { name: 'Saúde' })).toHaveCount(0);
      await page.getByRole('link', { name: 'Emitir', exact: true }).click();
    } else {
      await expect(page.getByRole('link', { name: 'Saúde' })).toHaveCount(0);
      await page.getByRole('link', { name: 'Emitir nota' }).click();
    }

    // 5. Fluxo de emissão em 4 etapas (Destinatário -> Itens -> Valores -> Revisão)
    await expect(page).toHaveURL(/\/emitir/);
    await expect(page.getByRole('heading', { name: /Emitir Nota Fiscal/i })).toBeVisible();
    await page.getByRole('button', { name: 'Continuar' }).click({ timeout: 5000 }); // -> Etapa 2
    await expect(page.locator('#emit-desc')).toBeVisible();
    await page.getByRole('button', { name: 'Continuar' }).click({ timeout: 5000 }); // -> Etapa 3
    await expect(page.locator('#emit-pay')).toBeVisible();
    await page.getByRole('button', { name: 'Continuar' }).click({ timeout: 5000 }); // -> Etapa 4
    await expect(page.getByText(/Revisão final antes de transmitir/i)).toBeVisible();

    await page.getByRole('button', { name: /Emitir nota de teste/i }).click();
    await expect(page.getByRole('status')).toContainText(/emitida em SIMULAÇÃO/i);

    // 6. Valida download REAL do PDF gerado (application/pdf começando com %PDF-)
    const pdfHref = await page.getByRole('link', { name: /Baixar PDF/i }).getAttribute('href');
    expect(pdfHref).toContain('format=pdf');
    const pdfRes = await page.request.get(pdfHref!);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()['content-type']).toContain('application/pdf');
    const pdfBytes = await pdfRes.body();
    expect(pdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    // 7. Abre Central de Notas e confirma que a nota aparece listada
    await page.goto('/notas');
    await expect(page.getByRole('heading', { name: /Central de Notas/i })).toBeVisible();
    await expect(page.getByText(/NFSE #/i).first()).toBeVisible();

    // 8. Sessão expirada (limpa cookies) -> rota protegida redireciona para /login
    await page.context().clearCookies();
    await page.goto('/notas');
    await expect(page).toHaveURL(/\/login/);
  });

  test('conta Saúde exibe menu Saúde e bloqueia receitas/atestados para Atendente', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /Atendente Clínica/i }).click();
    await page.getByRole('button', { name: 'Entrar no EmissorBR' }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/saude');
    await expect(page.getByRole('heading', { name: /Módulo Saúde/i })).toBeVisible();
    await page.getByRole('button', { name: /Fluxo B: Receitas/i }).click();
    await expect(page.getByText(/Acesso bloqueado/i)).toBeVisible();
  });
});
