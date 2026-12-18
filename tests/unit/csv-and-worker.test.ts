import { describe, it, expect } from 'vitest';
import { contactsToCsv, previewContactsCsv } from '@/modules/crm/csv';
import { computeCnpjCheckDigits } from '@/modules/validators/br';

describe('CRM Importação e Exportação CSV (Duplicidade, Alfanumérico 2026 e Erros por Linha)', () => {
  it('valida prévia CSV linha a linha, aceita CNPJ alfanumérico e bloqueia duplicidade', () => {
    const dv = computeCnpjCheckDigits('12ABC34501DE');
    const alpha = `12.ABC.345/01DE-${dv}`;
    const csv = [
      'nome;documento;email;cidade;uf;papel',
      `Empresa Alfanumerica;${alpha};a@test.local;São Paulo;SP;cliente`,
      `Empresa Duplicada;11.222.333/0001-81;b@test.local;São Paulo;SP;cliente`,
      `Linha Invalida;999;c@test.local;São Paulo;ZZZ;cliente`,
    ].join('\n');

    const preview = previewContactsCsv(csv, new Set(['11222333000181']));
    expect(preview.validCount).toBe(1);
    expect(preview.errorCount).toBe(2);
    expect(preview.rows[0].errors).toHaveLength(0);
    expect(preview.rows[0].personType).toBe('PJ');
    expect(preview.rows[1].errors[0]).toMatch(/já cadastrado/i);
    expect(preview.rows[2].errors.length).toBeGreaterThanOrEqual(2);

    const exported = contactsToCsv([
      { name: 'Alfa', person_type: 'PJ', document: alpha, email: 'a@test.local', phone: null, city_name: 'SP', state_uf: 'SP' },
    ]);
    expect(exported).toContain(alpha);
  });
});
