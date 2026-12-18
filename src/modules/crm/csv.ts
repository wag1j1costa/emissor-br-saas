import { isValidCpfOrCnpj, normalizeDocument } from '@/modules/validators/br';

export interface CsvContactRow {
  lineNumber: number;
  name: string;
  personType: 'PF' | 'PJ';
  document: string;
  documentClean: string;
  email: string;
  phone: string;
  cityName: string;
  stateUf: string;
  roles: string[];
  errors: string[];
}

export function previewContactsCsv(
  csvText: string,
  existingDocumentsClean: Set<string>,
): { rows: CsvContactRow[]; validCount: number; errorCount: number } {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return { rows: [], validCount: 0, errorCount: 0 };
  }

  const sep = lines[0].includes(';') ? ';' : ',';
  const headers = lines[0].split(sep).map((h) => h.trim().toLowerCase());
  const idx = (names: string[]) => headers.findIndex((h) => names.includes(h));

  const nameIdx = idx(['nome', 'name', 'razao_social']);
  const docIdx = idx(['documento', 'cpf_cnpj', 'cpf', 'cnpj', 'document']);
  const emailIdx = idx(['email', 'e-mail']);
  const phoneIdx = idx(['telefone', 'phone', 'celular']);
  const cityIdx = idx(['cidade', 'city', 'municipio']);
  const ufIdx = idx(['uf', 'estado', 'state']);
  const roleIdx = idx(['papel', 'tipo', 'role']);

  const seenInFile = new Set<string>();
  const rows: CsvContactRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
    const name = nameIdx >= 0 ? cols[nameIdx] || '' : '';
    const document = docIdx >= 0 ? cols[docIdx] || '' : '';
    const email = emailIdx >= 0 ? cols[emailIdx] || '' : '';
    const phone = phoneIdx >= 0 ? cols[phoneIdx] || '' : '';
    const cityName = cityIdx >= 0 ? cols[cityIdx] || '' : '';
    const stateUf = (ufIdx >= 0 ? cols[ufIdx] || '' : '').toUpperCase();
    const roleRaw = roleIdx >= 0 ? cols[roleIdx] || 'cliente' : 'cliente';

    const errors: string[] = [];
    if (!name || name.length < 2) {
      errors.push('Nome/Razão Social é obrigatório.');
    }

    let personType: 'PF' | 'PJ' = 'PF';
    let documentClean = '';
    if (document) {
      const check = isValidCpfOrCnpj(document);
      documentClean = check.normalized;
      if (!check.valid || !check.type) {
        errors.push(`CPF/CNPJ inválido (${document}). Aceitamos CPF numérico e CNPJ numérico ou alfanumérico.`);
      } else {
        personType = check.type;
        if (existingDocumentsClean.has(documentClean)) {
          errors.push(`Documento ${document} já cadastrado nesta organização (duplicidade bloqueada).`);
        } else if (seenInFile.has(documentClean)) {
          errors.push(`Documento ${document} repetido no próprio arquivo CSV.`);
        }
        seenInFile.add(documentClean);
      }
    }

    if (stateUf && !/^[A-Z]{2}$/.test(stateUf)) {
      errors.push(`UF inválida (${stateUf}). Use 2 letras (ex.: SP).`);
    }

    rows.push({
      lineNumber: i + 1,
      name,
      personType,
      document,
      documentClean: documentClean || normalizeDocument(document),
      email,
      phone,
      cityName,
      stateUf,
      roles: [roleRaw.toLowerCase() || 'cliente'],
      errors,
    });
  }

  const validCount = rows.filter((r) => r.errors.length === 0).length;
  return { rows, validCount, errorCount: rows.length - validCount };
}

export function contactsToCsv(
  contacts: Array<{
    name: string;
    person_type: string;
    document: string | null;
    email: string | null;
    phone: string | null;
    city_name: string | null;
    state_uf: string | null;
  }>,
): string {
  const header = 'nome;tipo_pessoa;documento;email;telefone;cidade;uf';
  const esc = (v: string | null | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = contacts.map((c) =>
    [esc(c.name), esc(c.person_type), esc(c.document), esc(c.email), esc(c.phone), esc(c.city_name), esc(c.state_uf)].join(';'),
  );
  return [header, ...lines].join('\n');
}
