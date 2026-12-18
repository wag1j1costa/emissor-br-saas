import fs from 'fs';
import path from 'path';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { encryptVaultSecret, decryptVaultSecret, createSignedFileToken } from '@/lib/security/crypto';

export interface StoredObject {
  storageKey: string;
  sizeBytes: number;
  mimeType: string;
}

function getS3Client(): S3Client | null {
  if (!process.env.S3_ENDPOINT || !process.env.S3_ACCESS_KEY_ID || !process.env.S3_SECRET_ACCESS_KEY) {
    return null;
  }
  return new S3Client({
    region: process.env.S3_REGION || 'sa-east-1',
    endpoint: process.env.S3_ENDPOINT,
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
    },
  });
}

function getLocalStorageDir(): string {
  const dir = process.env.STORAGE_LOCAL_DIR || './data/storage';
  return path.isAbsolute(dir) ? dir : path.resolve(process.cwd(), dir);
}

function sanitizeKey(storageKey: string): string {
  const clean = storageKey.replace(/\\/g, '/').replace(/^\/+/, '');
  if (clean.includes('..')) {
    throw new Error('Chave de armazenamento inválida.');
  }
  return clean;
}

export async function putPrivateObject(params: {
  orgId: string;
  category: 'fiscal' | 'attachments' | 'clinical' | 'exports';
  fileName: string;
  content: Buffer | string;
  mimeType: string;
}): Promise<StoredObject> {
  const buf = typeof params.content === 'string' ? Buffer.from(params.content, 'utf8') : params.content;
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storageKey = sanitizeKey(`${params.orgId}/${params.category}/${Date.now()}_${safeName}`);

  const s3 = getS3Client();
  if (s3) {
    await s3.send(
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET || 'emissor-br-privado',
        Key: storageKey,
        Body: buf,
        ContentType: params.mimeType,
        ServerSideEncryption: 'AES256',
      }),
    );
  } else {
    const filePath = path.join(getLocalStorageDir(), storageKey + '.enc');
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    // Store encrypted at rest in local vault
    const encrypted = encryptVaultSecret(buf.toString('base64'));
    fs.writeFileSync(filePath, encrypted, 'utf8');
  }

  return {
    storageKey,
    sizeBytes: buf.length,
    mimeType: params.mimeType,
  };
}

export async function getPrivateObject(orgId: string, storageKey: string): Promise<Buffer> {
  const clean = sanitizeKey(storageKey);
  if (!clean.startsWith(`${orgId}/`)) {
    throw new Error('Acesso negado: o arquivo não pertence à organização ativa.');
  }

  const s3 = getS3Client();
  if (s3) {
    const res = await s3.send(
      new GetObjectCommand({
        Bucket: process.env.S3_BUCKET || 'emissor-br-privado',
        Key: clean,
      }),
    );
    const bytes = await res.Body?.transformToByteArray();
    if (!bytes) throw new Error('Arquivo não encontrado no armazenamento privado.');
    return Buffer.from(bytes);
  }

  const filePath = path.join(getLocalStorageDir(), clean + '.enc');
  if (!fs.existsSync(filePath)) {
    throw new Error('Arquivo não encontrado no cofre local.');
  }
  const enc = fs.readFileSync(filePath, 'utf8');
  const base64 = decryptVaultSecret(enc);
  return Buffer.from(base64, 'base64');
}

export async function deletePrivateObject(orgId: string, storageKey: string): Promise<void> {
  const clean = sanitizeKey(storageKey);
  if (!clean.startsWith(`${orgId}/`)) {
    throw new Error('Acesso negado ao remover arquivo.');
  }
  const s3 = getS3Client();
  if (s3) {
    await s3.send(
      new DeleteObjectCommand({
        Bucket: process.env.S3_BUCKET || 'emissor-br-privado',
        Key: clean,
      }),
    );
  } else {
    const filePath = path.join(getLocalStorageDir(), clean + '.enc');
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }
}

export async function generateTemporaryDownloadUrl(params: {
  orgId: string;
  storageKey: string;
  isClinical: boolean;
  expiresInSeconds?: number;
}): Promise<string> {
  const clean = sanitizeKey(params.storageKey);
  if (!clean.startsWith(`${params.orgId}/`)) {
    throw new Error('Acesso negado para gerar URL temporária.');
  }
  const s3 = getS3Client();
  if (s3 && !params.isClinical) {
    return getSignedUrl(
      s3,
      new GetObjectCommand({
        Bucket: process.env.S3_BUCKET || 'emissor-br-privado',
        Key: clean,
      }),
      { expiresIn: params.expiresInSeconds ?? 300 },
    );
  }
  const token = createSignedFileToken({
    orgId: params.orgId,
    storageKey: clean,
    isClinical: params.isClinical,
    expiresAtMs: Date.now() + (params.expiresInSeconds ?? 300) * 1000,
  });
  return `/api/files/${encodeURIComponent(token)}`;
}
