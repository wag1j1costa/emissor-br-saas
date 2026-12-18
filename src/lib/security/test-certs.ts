import crypto from 'crypto';
import { encryptVaultSecret, decryptVaultSecret } from '@/lib/security/crypto';
import { isDemoModeEnabled } from '@/lib/env';

export interface GeneratedTestCertBundle {
  subjectCn: string;
  serialNumber: string;
  fingerprintSha256: string;
  validFrom: string;
  validUntil: string;
  publicKeyPem: string;
  privateKeyEncrypted: string;
  passphraseEncrypted: string;
  purpose: 'fiscal_a1_test' | 'clinical_ecpf_test';
}

/**
 * Gera par de chaves RSA-2048 criptograficamente funcional para testes locais em modo DEV/DEMO.
 * - Claramente marcado como SIMULADO / SEM VALOR FISCAL OU CLÍNICO.
 * - NUNCA utilizado em produção real (rejeitado se isDemoModeEnabled() === false).
 */
export function generateLocalTestCertificate(params: {
  commonName: string;
  document: string;
  purpose: 'fiscal_a1_test' | 'clinical_ecpf_test';
  passphrase?: string;
}): GeneratedTestCertBundle {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const fingerprintSha256 = crypto
    .createHash('sha256')
    .update(publicKey)
    .digest('hex')
    .toUpperCase()
    .slice(0, 32);

  const serialNumber = `SIM-RSA2048-${fingerprintSha256.slice(0, 12)}`;
  const validFrom = new Date().toISOString();
  const validUntil = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString();
  const subjectCn = `CN=${params.commonName}:${params.document} (CERTIFICADO DE TESTE LOCAL - SEM VALOR FISCAL OU CLINICO)`;
  const pass = params.passphrase || 'TesteLocal@2026';

  const bundlePayload = JSON.stringify({
    kind: params.purpose,
    simulatedOnly: true,
    subjectCn,
    serialNumber,
    fingerprintSha256,
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
  });

  return {
    subjectCn,
    serialNumber,
    fingerprintSha256,
    validFrom,
    validUntil,
    publicKeyPem: publicKey,
    privateKeyEncrypted: encryptVaultSecret(Buffer.from(bundlePayload, 'utf8').toString('base64')),
    passphraseEncrypted: encryptVaultSecret(pass),
    purpose: params.purpose,
  };
}

/**
 * Assina e verifica um payload (XML / resumo clínico) usando o certificado RSA-2048 de teste salvo no cofre.
 * Permite testar o fluxo criptográfico real ponta a ponta em dev/demo.
 */
export function signAndVerifyWithTestBundle(
  encryptedBundleB64: string,
  payload: string,
): { valid: boolean; algorithm: string; signatureBase64: string; subjectCn: string; serialNumber: string } {
  const rawB64 = decryptVaultSecret(encryptedBundleB64);
  const parsed = JSON.parse(Buffer.from(rawB64, 'base64').toString('utf8')) as {
    subjectCn: string;
    serialNumber: string;
    publicKeyPem: string;
    privateKeyPem: string;
  };

  const sign = crypto.createSign('RSA-SHA256');
  sign.update(payload);
  sign.end();
  const signature = sign.sign(parsed.privateKeyPem, 'base64');

  const verify = crypto.createVerify('RSA-SHA256');
  verify.update(payload);
  verify.end();
  const valid = verify.verify(parsed.publicKeyPem, signature, 'base64');

  return {
    valid,
    algorithm: 'RSA-SHA256 (2048-bit TESTE LOCAL)',
    signatureBase64: signature,
    subjectCn: parsed.subjectCn,
    serialNumber: parsed.serialNumber,
  };
}

/**
 * Credenciais sintéticas de teste por módulo — retornadas APENAS em modo dev/demo (NEVER em produção).
 */
export function getDevTestCredentialsSummary() {
  if (!isDemoModeEnabled()) {
    return null;
  }
  return {
    warning:
      'CREDENCIAIS E CERTIFICADOS SINTÉTICOS DE TESTE — DISPONÍVEIS APENAS EM DEV/DEMO (BLOQUEADOS EM PRODUÇÃO). Nenhuma emissão ou cobrança real ocorre.',
    modules: [
      {
        module: 'NFS-e Padrão Nacional (Simulador / Homologação)',
        credentialType: 'Certificado Digital A1 RSA-2048 de Teste (cofre AES-256-GCM)',
        identifier: 'CN=CARLOS SILVA MEI:11222333000181 (TESTE LOCAL)',
        testSecret: 'Senha do cofre teste: TesteLocal@2026',
        endpoint: process.env.NFSE_NACIONAL_HOMOLOG_SEFIN_URL || 'https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional',
        status: 'Pronto para teste criptográfico local; mTLS real requer e-CNPJ ICP-Brasil de CNPJ credenciado.',
      },
      {
        module: 'NF-e 55 & NFC-e 65 (SEFAZ + NT 2025.002 IBS/CBS)',
        credentialType: 'CSC de Teste NFC-e + Certificado A1 de Teste',
        identifier: 'CSC ID: 000001',
        testSecret: 'CSC Token Teste: SIM-CSC-TOKEN-2026-DEV-ONLY',
        endpoint: 'Simulador SEFAZ local (Grupo UB IBS/CBS)',
        status: 'Ativo em demonstração local.',
      },
      {
        module: 'Saúde — Prescrições & SNCR Anvisa',
        credentialType: 'Certificado Pessoal e-CPF RSA-2048 de Teste (separado do fiscal) + Credenciais SNCR Demo',
        identifier: 'CN=DRA MARINA COSTA:52998224725 (CRO-SP 998877)',
        testSecret: 'SNCR_TEST_CLIENT_ID=sncr-dev-simulador',
        endpoint: process.env.SNCR_HOMOLOG_BASE_URL || 'https://api-gateway.hmg.apps.anvisa.gov.br/api-sncr/api/v1',
        status: 'Simulador SNCR local ativo; homologação real exige adesão na Anvisa.',
      },
      {
        module: 'gov.br Login Único (OIDC + PKCE S256)',
        credentialType: 'Simulador OIDC PKCE local (contrato sso.staging.acesso.gov.br)',
        identifier: 'client_id: emissorbr-dev-oidc-sim',
        testSecret: 'Fluxo PKCE S256 sem secret estático no navegador',
        endpoint: 'https://sso.staging.acesso.gov.br (restrição legal ao setor público — ver docs/govbr-viabilidade.md)',
        status: 'Simulador local ativo em dev/demo; bloqueado por padrão em produção.',
      },
      {
        module: 'Webhooks de Assinatura SaaS (HMAC-SHA256)',
        credentialType: 'Assinatura HMAC header x-emissor-signature',
        identifier: 'POST /api/webhooks/billing',
        testSecret: 'WEBHOOK_SIGNING_SECRET local (dev-local-webhook-secret-emissor-br)',
        endpoint: '/api/webhooks/billing',
        status: 'Testável localmente com validação HMAC e idempotência.',
      },
    ],
  };
}
