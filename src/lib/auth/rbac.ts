export type Role =
  | 'owner'
  | 'admin'
  | 'attendant'
  | 'finance'
  | 'accountant'
  | 'health_professional';

export type Permission =
  | 'org:manage'
  | 'team:manage'
  | 'fiscal:read'
  | 'fiscal:emit'
  | 'fiscal:cancel'
  | 'fiscal:config'
  | 'fiscal:accountant_package'
  | 'crm:read'
  | 'crm:write'
  | 'crm:export'
  | 'catalog:read'
  | 'catalog:write'
  | 'finance:read'
  | 'finance:write'
  | 'calculators:read'
  | 'health:schedule'
  | 'health:receita_saude'
  | 'clinical:read'
  | 'clinical:prescribe'
  | 'clinical:attest'
  | 'lgpd:manage'
  | 'saas:billing'
  | 'admin:ops';

export const ROLE_LABELS: Record<Role, string> = {
  owner: 'Proprietário',
  admin: 'Administrador',
  attendant: 'Atendente',
  finance: 'Financeiro',
  accountant: 'Contador',
  health_professional: 'Profissional de Saúde',
};

const BASE_ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  owner: [
    'org:manage',
    'team:manage',
    'fiscal:read',
    'fiscal:emit',
    'fiscal:cancel',
    'fiscal:config',
    'fiscal:accountant_package',
    'crm:read',
    'crm:write',
    'crm:export',
    'catalog:read',
    'catalog:write',
    'finance:read',
    'finance:write',
    'calculators:read',
    'health:schedule',
    'health:receita_saude',
    // IMPORTANTE: Proprietário NÃO recebe clinical:read / clinical:prescribe / clinical:attest automaticamente!
    'lgpd:manage',
    'saas:billing',
  ],
  admin: [
    'org:manage',
    'team:manage',
    'fiscal:read',
    'fiscal:emit',
    'fiscal:cancel',
    'fiscal:config',
    'fiscal:accountant_package',
    'crm:read',
    'crm:write',
    'crm:export',
    'catalog:read',
    'catalog:write',
    'finance:read',
    'finance:write',
    'calculators:read',
    'health:schedule',
    'health:receita_saude',
    'lgpd:manage',
  ],
  attendant: [
    'fiscal:read',
    'fiscal:emit',
    'crm:read',
    'crm:write',
    'catalog:read',
    'health:schedule',
    'calculators:read',
    // NUNCA tem acesso clínico (receitas/atestados/prontuário)
  ],
  finance: [
    'fiscal:read',
    'fiscal:accountant_package',
    'crm:read',
    'catalog:read',
    'finance:read',
    'finance:write',
    'calculators:read',
    'health:receita_saude',
    'saas:billing',
  ],
  accountant: [
    'fiscal:read',
    'fiscal:config', // Pode revisar configurações fiscais sem acessar informações clínicas
    'fiscal:accountant_package',
    'crm:read',
    'catalog:read',
    'finance:read',
    'calculators:read',
    // NUNCA tem acesso clínico (receitas/atestados/prontuário)
  ],
  health_professional: [
    'fiscal:read',
    'crm:read',
    'crm:write',
    'catalog:read',
    'calculators:read',
    'health:schedule',
    'health:receita_saude',
    'clinical:read',
    'clinical:prescribe',
    'clinical:attest',
  ],
};

export function hasClinicalPrivilege(role: Role, clinicalAccessGranted: boolean): boolean {
  // Atendente, contador e financeiro NUNCA recebem acesso clínico.
  if (role === 'attendant' || role === 'accountant' || role === 'finance') {
    return false;
  }
  if (role === 'health_professional') {
    return true;
  }
  // Owner/Admin só podem acessar conteúdo clínico se explicitamente habilitados como profissional
  return clinicalAccessGranted === true;
}

export function getEffectivePermissions(
  role: Role,
  clinicalAccessGranted: boolean,
  isPlatformAdmin = false,
): Set<Permission> {
  const perms = new Set<Permission>(BASE_ROLE_PERMISSIONS[role] ?? []);

  if (hasClinicalPrivilege(role, clinicalAccessGranted)) {
    perms.add('clinical:read');
    if (role === 'health_professional') {
      perms.add('clinical:prescribe');
      perms.add('clinical:attest');
    }
  } else {
    perms.delete('clinical:read');
    perms.delete('clinical:prescribe');
    perms.delete('clinical:attest');
  }

  if (isPlatformAdmin) {
    perms.add('admin:ops');
  }
  return perms;
}

export function can(
  role: Role,
  clinicalAccessGranted: boolean,
  permission: Permission,
  isPlatformAdmin = false,
): boolean {
  return getEffectivePermissions(role, clinicalAccessGranted, isPlatformAdmin).has(permission);
}

export const PERMISSION_MATRIX_DOCS = Object.entries(BASE_ROLE_PERMISSIONS).map(([role, permissions]) => ({
  role: role as Role,
  label: ROLE_LABELS[role as Role],
  permissions,
  automaticClinicalAccess: role === 'health_professional',
}));
