/**
 * Controle centralizado de exposição de contas e dados de demonstração.
 *
 * REGRA DE PRODUÇÃO:
 * - Em produção (`NODE_ENV === 'production'`), contas de teste ficam DESATIVADAS por padrão
 *   (não são criadas no seed, não aparecem na tela de login e têm login bloqueado).
 * - Para habilitar explicitamente em ambiente de homologação/sandbox/E2E, defina `ENABLE_DEMO_ACCOUNTS=true`.
 */
export function isDemoModeEnabled(): boolean {
  if (process.env.ENABLE_DEMO_ACCOUNTS === 'true') {
    return true;
  }
  if (process.env.ENABLE_DEMO_ACCOUNTS === 'false') {
    return false;
  }
  return process.env.NODE_ENV !== 'production';
}

export interface DemoAccountDescriptor {
  label: string;
  email: string;
  pass: string;
  desc: string;
}

export function getDemoAccountsForServer(): DemoAccountDescriptor[] {
  if (!isDemoModeEnabled()) {
    return [];
  }
  return [
    {
      label: 'Técnico MEI (Serviços + Peças)',
      email: 'tecnico@demo.emissor.local',
      pass: 'Demo@1234',
      desc: 'Emite NFS-e para CNPJ, NF-e/NFC-e e OS mista sem duplicar receita.',
    },
    {
      label: 'Contador (Acesso Fiscal sem Saúde)',
      email: 'contador@demo.emissor.local',
      pass: 'Demo@1234',
      desc: 'Revisa configurações fiscais, calculadoras e baixa pacote mensal.',
    },
    {
      label: 'Dra. Marina (Saúde PF + Clínica PJ)',
      email: 'dra.marina@demo.emissor.local',
      pass: 'Demo@1234',
      desc: 'Receita Saúde parcelada, prescrições (SNCR) e atestados restritos.',
    },
    {
      label: 'Atendente Clínica (Sem Acesso Clínico)',
      email: 'atendente@demo.emissor.local',
      pass: 'Demo@1234',
      desc: 'Opera agenda e cadastros, bloqueada para receitas e atestados.',
    },
    {
      label: 'Admin Operacional Plataforma',
      email: 'admin@demo.emissor.local',
      pass: 'Admin@1234',
      desc: 'Métricas agregadas, saúde das integrações e fila sem conteúdo privado.',
    },
  ];
}
