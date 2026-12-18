import zlib from 'zlib';
import https from 'https';
import Decimal from 'decimal.js';
import { SIMULATION_BANNER } from '@/modules/fiscal/coverage-matrix';
import { formatBRL, formatDocument, normalizeDocument } from '@/modules/validators/br';

export interface NfseDpsInput {
  idDps: string;
  environment: 'demo' | 'homologacao' | 'producao';
  competence: string; // YYYY-MM
  issueDateIso: string;
  series: string;
  number: number;
  issuer: {
    document: string;
    legalName: string;
    municipalRegistration?: string | null;
    taxRegime: string;
    cityIbge: string;
    cityName: string;
    stateUf: string;
  };
  recipient: {
    personType: 'PF' | 'PJ';
    document: string;
    name: string;
    email?: string | null;
    cityIbge?: string | null;
    cityName?: string | null;
    stateUf?: string | null;
    addressLine?: string | null;
  };
  service: {
    publicDescription: string;
    lc116Code?: string | null;
    municipalServiceCode?: string | null;
    serviceCityIbge: string;
    serviceCityName: string;
    grossAmount: string;
    discountAmount: string;
    deductionAmount: string;
    issRate: string;
    issRetained: boolean;
    retentions?: {
      irrf?: string;
      inss?: string;
      pis?: string;
      cofins?: string;
      csll?: string;
    };
  };
  simulateTimeout?: boolean;
  simulateExternalFailure?: boolean;
}

export interface FiscalTransmissionResult {
  outcome: 'authorized' | 'rejected' | 'uncertain';
  isSimulated: boolean;
  providerName: string;
  accessKey?: string;
  protocol?: string;
  xmlContent?: string;
  friendlyError?: string;
  technicalError?: Record<string, unknown>;
  rawRequest?: Record<string, unknown>;
  rawResponse?: Record<string, unknown>;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Gera o XML da DPS (Declaração de Prestação de Serviços) seguindo o leiaute
 * do Padrão Nacional NFS-e (Anexo I SNNFSe + estrutura preparatória IBS/CBS).
 */
export function buildNfseDpsXml(input: NfseDpsInput): string {
  const tpAmb = input.environment === 'producao' ? '1' : '2';
  const issuerDoc = normalizeDocument(input.issuer.document);
  const recipientDoc = normalizeDocument(input.recipient.document);
  const optSimples =
    input.issuer.taxRegime === 'MEI' ? '2' : input.issuer.taxRegime === 'SIMPLES_NACIONAL' ? '3' : '1';
  const gross = new Decimal(input.service.grossAmount).toFixed(2);
  const descIncond = new Decimal(input.service.discountAmount || 0).toFixed(2);
  const issRatePct = new Decimal(input.service.issRate || 0).toFixed(2);
  const simComment =
    input.environment === 'demo'
      ? `<!-- ${SIMULATION_BANNER} — NAO POSSUI VALIDADE JURIDICA OU FISCAL -->\n`
      : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
${simComment}<DPS xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.00">
  <infDPS Id="${escapeXml(input.idDps)}">
    <tpAmb>${tpAmb}</tpAmb>
    <dhEmi>${escapeXml(input.issueDateIso)}</dhEmi>
    <verAplic>EmissorBR-1.0.0</verAplic>
    <serie>${escapeXml(input.series)}</serie>
    <nDPS>${input.number}</nDPS>
    <dCompet>${escapeXml(input.competence)}-01</dCompet>
    <tpEmit>1</tpEmit>
    <cLocEmi>${escapeXml(input.issuer.cityIbge)}</cLocEmi>
    <prest>
      ${issuerDoc.length === 14 ? `<CNPJ>${escapeXml(issuerDoc)}</CNPJ>` : `<CPF>${escapeXml(issuerDoc)}</CPF>`}
      ${input.issuer.municipalRegistration ? `<IM>${escapeXml(input.issuer.municipalRegistration)}</IM>` : ''}
      <xNome>${escapeXml(input.issuer.legalName)}</xNome>
      <regTrib>
        <opSimpNac>${optSimples}</opSimpNac>
        <regEspTrib>0</regEspTrib>
      </regTrib>
    </prest>
    <toma>
      ${input.recipient.personType === 'PJ' ? `<CNPJ>${escapeXml(recipientDoc)}</CNPJ>` : `<CPF>${escapeXml(recipientDoc)}</CPF>`}
      <xNome>${escapeXml(input.recipient.name)}</xNome>
      ${input.recipient.email ? `<email>${escapeXml(input.recipient.email)}</email>` : ''}
    </toma>
    <serv>
      <locPrest>
        <cLocPrestacao>${escapeXml(input.service.serviceCityIbge)}</cLocPrestacao>
      </locPrest>
      <cServ>
        <cTribNac>${escapeXml(input.service.lc116Code || '')}</cTribNac>
        <cTribMun>${escapeXml(input.service.municipalServiceCode || '')}</cTribMun>
        <xDescServ>${escapeXml(input.service.publicDescription)}</xDescServ>
      </cServ>
    </serv>
    <valores>
      <vServPrest>
        <vServ>${gross}</vServ>
      </vServPrest>
      <vDescCondIncond>
        <vDescIncond>${descIncond}</vDescIncond>
      </vDescCondIncond>
      <trib>
        <tribMun>
          <tribISSQN>1</tribISSQN>
          <tpRetISSQN>${input.service.issRetained ? '2' : '1'}</tpRetISSQN>
          <pAliq>${issRatePct}</pAliq>
        </tribMun>
        <totTrib>
          <indTotTrib>0</indTotTrib>
        </totTrib>
      </trib>
    </valores>
  </infDPS>
</DPS>`;
}

/**
 * Empacota a DPS em GZip + Base64 no contrato JSON oficial da SEFIN Nacional (`POST /nfse`).
 */
export function buildSefinNacionalPayload(dpsXml: string): { dpsXmlGZipB64: string } {
  const gz = zlib.gzipSync(Buffer.from(dpsXml, 'utf8'));
  return { dpsXmlGZipB64: gz.toString('base64') };
}

/**
 * Validação pré-transmissão de NFS-e com mensagens em linguagem simples
 * preservando código técnico oficial para o contador.
 */
export function validateNfseDps(input: NfseDpsInput): {
  valid: boolean;
  friendlyError?: string;
  technicalError?: Record<string, unknown>;
} {
  if (!input.service.municipalServiceCode || input.service.municipalServiceCode.trim() === '') {
    return {
      valid: false,
      friendlyError:
        'Falta o código do serviço em sua cidade. Abra o cadastro do serviço e selecione o código municipal.',
      technicalError: {
        code: 'E0160',
        field: 'serv.cServ.cTribMun',
        detail: 'Código de tributação municipal (cTribMun) obrigatório para emissão da DPS no município informado.',
        cityIbge: input.service.serviceCityIbge,
      },
    };
  }

  if (!input.service.lc116Code || input.service.lc116Code.trim() === '') {
    return {
      valid: false,
      friendlyError:
        'Falta a classificação nacional do serviço (LC 116). Abra o cadastro do serviço e informe o código nacional (ex.: 14.01 ou 01.07).',
      technicalError: {
        code: 'E0161',
        field: 'serv.cServ.cTribNac',
        detail: 'Código de tributação nacional (cTribNac) ausente na DPS.',
      },
    };
  }

  if (new Decimal(input.service.grossAmount || 0).lte(0)) {
    return {
      valid: false,
      friendlyError: 'O valor do serviço deve ser maior que R$ 0,00.',
      technicalError: {
        code: 'E0210',
        field: 'valores.vServPrest.vServ',
        detail: 'Valor dos serviços inválido ou zerado.',
      },
    };
  }

  if (!input.recipient.document || normalizeDocument(input.recipient.document).length < 11) {
    return {
      valid: false,
      friendlyError: 'Informe um CPF ou CNPJ válido para o cliente (tomador) antes de emitir.',
      technicalError: {
        code: 'E0115',
        field: 'toma.CNPJ/CPF',
        detail: 'Documento do tomador ausente ou em formato inválido.',
      },
    };
  }

  if (!input.service.publicDescription || input.service.publicDescription.trim().length < 5) {
    return {
      valid: false,
      friendlyError: 'Descreva brevemente o serviço prestado (mínimo de 5 caracteres) para constar na nota.',
      technicalError: {
        code: 'E0165',
        field: 'serv.cServ.xDescServ',
        detail: 'Descrição do serviço (xDescServ) muito curta ou vazia.',
      },
    };
  }

  return { valid: true };
}

/**
 * Conector real da API REST SEFIN Nacional (Produção Restrita / Homologação) com mTLS.
 * NUNCA converte erro externo em sucesso simulado.
 */
export async function transmitNfseRealHomologacao(params: {
  dpsXml: string;
  pfxBuffer?: Buffer;
  passphrase?: string;
}): Promise<FiscalTransmissionResult> {
  const baseUrl =
    process.env.NFSE_NACIONAL_HOMOLOG_SEFIN_URL ||
    'https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional';

  if (!params.pfxBuffer || !params.passphrase) {
    return {
      outcome: 'rejected',
      isSimulated: false,
      providerName: 'NFSE_NACIONAL_HOMOLOGACAO',
      friendlyError:
        'Para transmitir na Homologação real da NFS-e Nacional é necessário configurar um certificado digital ICP-Brasil A1 válido no cadastro do emissor. Para testes sem certificado, utilize o ambiente de Demonstração.',
      technicalError: {
        code: 'CERT_MTLS_REQUIRED',
        endpoint: `${baseUrl}/nfse`,
        detail: 'Autenticação mútua TLS (mTLS) exigida pela SEFIN Nacional (gov.br/nfse).',
      },
    };
  }

  const payload = buildSefinNacionalPayload(params.dpsXml);
  const bodyStr = JSON.stringify(payload);
  const endpoint = new URL(`${baseUrl}/nfse`);

  return new Promise<FiscalTransmissionResult>((resolve) => {
    const req = https.request(
      {
        hostname: endpoint.hostname,
        port: endpoint.port || 443,
        path: endpoint.pathname,
        method: 'POST',
        pfx: params.pfxBuffer,
        passphrase: params.passphrase,
        timeout: 15000,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(bodyStr),
          Accept: 'application/json',
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data || '{}');
            if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300 && parsed.chaveAcesso) {
              resolve({
                outcome: 'authorized',
                isSimulated: false,
                providerName: 'NFSE_NACIONAL_HOMOLOGACAO',
                accessKey: String(parsed.chaveAcesso),
                protocol: String(parsed.nNFSe || parsed.chaveAcesso),
                xmlContent: parsed.nfseXmlGZipB64
                  ? zlib.gunzipSync(Buffer.from(parsed.nfseXmlGZipB64, 'base64')).toString('utf8')
                  : params.dpsXml,
                rawRequest: { endpoint: endpoint.toString(), payloadSize: bodyStr.length },
                rawResponse: parsed,
              });
            } else {
              resolve({
                outcome: 'rejected',
                isSimulated: false,
                providerName: 'NFSE_NACIONAL_HOMOLOGACAO',
                friendlyError:
                  'A SEFIN Nacional (Homologação) recusou o envio da DPS. Verifique os detalhes técnicos para o contador.',
                technicalError: {
                  httpStatus: res.statusCode,
                  response: parsed,
                },
                rawResponse: parsed,
              });
            }
          } catch {
            resolve({
              outcome: 'rejected',
              isSimulated: false,
              providerName: 'NFSE_NACIONAL_HOMOLOGACAO',
              friendlyError: 'Resposta inesperada da SEFIN Nacional (Homologação). A falha não foi convertida em sucesso.',
              technicalError: { httpStatus: res.statusCode, rawBody: data.slice(0, 500) },
            });
          }
        });
      },
    );

    req.on('timeout', () => {
      req.destroy();
      resolve({
        outcome: 'uncertain',
        isSimulated: false,
        providerName: 'NFSE_NACIONAL_HOMOLOGACAO',
        friendlyError:
          'Tempo esgotado na comunicação com a SEFIN Nacional. Consulte a situação antes de tentar reenviar para evitar duplicidade.',
        technicalError: { code: 'ETIMEDOUT', endpoint: endpoint.toString() },
      });
    });

    req.on('error', (err) => {
      resolve({
        outcome: 'rejected',
        isSimulated: false,
        providerName: 'NFSE_NACIONAL_HOMOLOGACAO',
        friendlyError:
          'Não foi possível conectar à SEFIN Nacional (Homologação). Verifique certificado, rede e disponibilidade do portal.',
        technicalError: { code: 'NETWORK_OR_TLS_ERROR', message: err.message, endpoint: endpoint.toString() },
      });
    });

    req.write(bodyStr);
    req.end();
  });
}

/**
 * Simulador determinístico para ambiente DEMO (e testes automatizados).
 * SEMPRE gera identificadores claramente marcados como SIMULADOS (nunca parecidos com protocolos oficiais).
 */
export function simulateNfseTransmission(input: NfseDpsInput): FiscalTransmissionResult {
  const dpsXml = buildNfseDpsXml(input);
  const validation = validateNfseDps(input);

  if (!validation.valid) {
    return {
      outcome: 'rejected',
      isSimulated: true,
      providerName: 'SIMULADOR_NFSE_NACIONAL',
      xmlContent: dpsXml,
      friendlyError: validation.friendlyError,
      technicalError: validation.technicalError,
      rawRequest: { idDps: input.idDps, environment: input.environment },
      rawResponse: { simulated: true, banner: SIMULATION_BANNER, rejected: true, error: validation.technicalError },
    };
  }

  if (input.simulateExternalFailure) {
    return {
      outcome: 'rejected',
      isSimulated: false,
      providerName: 'NFSE_NACIONAL_EXTERNO',
      friendlyError:
        'Falha na comunicação com o autorizador externo. A emissão não foi concluída e não foi convertida em simulação.',
      technicalError: {
        code: 'EXTERNAL_PROVIDER_UNAVAILABLE',
        detail: 'Serviço externo indisponível (HTTP 503).',
      },
    };
  }

  if (input.simulateTimeout) {
    return {
      outcome: 'uncertain',
      isSimulated: true,
      providerName: 'SIMULADOR_NFSE_NACIONAL',
      xmlContent: dpsXml,
      friendlyError:
        'A resposta demorou mais do que o esperado (retorno incerto). Execute a reconciliação/consulta antes de qualquer novo envio para não duplicar a nota.',
      technicalError: {
        code: 'TIMEOUT_RECONCILE_REQUIRED',
        idDps: input.idDps,
        action: 'GET /dps/{idDps}',
      },
      rawRequest: { idDps: input.idDps },
      rawResponse: { status: 'uncertain', banner: SIMULATION_BANNER },
    };
  }

  // Prefixo explícito SIM- para jamais ser confundido com chave oficial de 50 dígitos ou protocolo real
  const simKey = `SIM-NFSE-${input.competence.replace('-', '')}-${String(input.number).padStart(6, '0')}`;
  const simProtocol = `SIM-PROTO-NFSE-${input.number}`;

  return {
    outcome: 'authorized',
    isSimulated: true,
    providerName: 'SIMULADOR_NFSE_NACIONAL',
    accessKey: simKey,
    protocol: simProtocol,
    xmlContent: dpsXml,
    rawRequest: { idDps: input.idDps, payloadGzipPreview: buildSefinNacionalPayload(dpsXml).dpsXmlGZipB64.slice(0, 64) },
    rawResponse: {
      simulated: true,
      banner: SIMULATION_BANNER,
      accessKey: simKey,
      protocol: simProtocol,
      authorizedAt: new Date().toISOString(),
    },
  };
}

/**
 * Renderiza representação auxiliar DANFSe (HTML imprimível em PDF)
 * diferenciando claramente documento auxiliar vs XML autorizado e exibindo marca d'água em simulação.
 */
export function renderDanfseHtml(doc: {
  id: string;
  isSimulated: boolean;
  environment: string;
  number: number | null;
  series: string;
  accessKey: string | null;
  protocol: string | null;
  competence: string;
  issueDate: string;
  issuerName: string;
  issuerDocument: string;
  issuerCity: string;
  recipientName: string;
  recipientDocument: string;
  publicDescription: string;
  grossAmount: string | number;
  discountAmount: string | number;
  retentionsTotal: string | number;
  issAmount: string | number;
  issRetained: boolean;
  netAmount: string | number;
}): string {
  const banner = doc.isSimulated
    ? `<div style="background:#b91c1c;color:#fff;padding:12px;text-align:center;font-weight:700;letter-spacing:0.5px;margin-bottom:16px;">${SIMULATION_BANNER}</div>`
    : doc.environment === 'homologacao'
      ? `<div style="background:#b45309;color:#fff;padding:10px;text-align:center;font-weight:700;margin-bottom:16px;">AMBIENTE DE HOMOLOGAÇÃO — SEM VALOR FISCAL</div>`
      : '';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>DANFSe Auxiliar #${doc.number ?? 'Rascunho'}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; max-width: 820px; margin: 24px auto; padding: 16px; }
    .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; margin-bottom: 16px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .label { font-size: 12px; color: #475569; text-transform: uppercase; }
    .val { font-size: 14px; font-weight: 600; margin-top: 2px; }
    .aux-note { font-size: 12px; color: #334155; background: #f1f5f9; padding: 10px; border-radius: 6px; }
  </style>
</head>
<body>
  ${banner}
  <div class="aux-note">
    <strong>Documento Auxiliar (DANFSe):</strong> Esta visualização facilita conferência e impressão. O documento eletrônico oficial é o XML autorizado acompanhado do respectivo protocolo.
  </div>
  <h1>DANFSe — Nota Fiscal de Serviço ${doc.isSimulated ? '(SIMULADA)' : ''}</h1>
  <div class="card grid">
    <div><div class="label">Número / Série</div><div class="val">${doc.number ?? 'Pendente'} / ${escapeXml(doc.series)}</div></div>
    <div><div class="label">Competência</div><div class="val">${escapeXml(doc.competence)}</div></div>
    <div><div class="label">Chave / Referência</div><div class="val">${escapeXml(doc.accessKey || 'Não gerada')}</div></div>
    <div><div class="label">Protocolo</div><div class="val">${escapeXml(doc.protocol || 'Não gerado')}</div></div>
  </div>
  <div class="card grid">
    <div>
      <div class="label">Prestador (Emissor)</div>
      <div class="val">${escapeXml(doc.issuerName)}</div>
      <div>${escapeXml(formatDocument(doc.issuerDocument))} — ${escapeXml(doc.issuerCity)}</div>
    </div>
    <div>
      <div class="label">Tomador (Cliente)</div>
      <div class="val">${escapeXml(doc.recipientName)}</div>
      <div>${escapeXml(formatDocument(doc.recipientDocument))}</div>
    </div>
  </div>
  <div class="card">
    <div class="label">Discriminação do Serviço</div>
    <p>${escapeXml(doc.publicDescription)}</p>
  </div>
  <div class="card grid">
    <div><div class="label">Valor Bruto</div><div class="val">${formatBRL(doc.grossAmount)}</div></div>
    <div><div class="label">Descontos</div><div class="val">${formatBRL(doc.discountAmount)}</div></div>
    <div><div class="label">ISS (${doc.issRetained ? 'Retido' : 'Próprio'})</div><div class="val">${formatBRL(doc.issAmount)}</div></div>
    <div><div class="label">Total Retenções</div><div class="val">${formatBRL(doc.retentionsTotal)}</div></div>
    <div><div class="label">Valor Líquido</div><div class="val" style="font-size:18px;color:#0f766e;">${formatBRL(doc.netAmount)}</div></div>
  </div>
</body>
</html>`;
}
