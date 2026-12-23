import fs from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { parseEnv, type StorageConfig } from "@/lib/env";

export interface PutObjectInput {
  key: string;
  body: Buffer;
  contentType: string;
}

export interface PutObjectResult {
  key: string;
  publicUrl: string;
}

export interface StoredObject {
  body: Buffer;
  contentType: string;
}

export interface ObjectStorageAdapter {
  putObject(input: PutObjectInput): Promise<PutObjectResult>;
  deleteObject(key: string): Promise<void>;
  getObject(key: string): Promise<StoredObject | null>;
}

const SAFE_KEY_SEGMENT = /^[a-zA-Z0-9._-]+$/;

export function assertSafeObjectKey(key: string): string {
  const normalized = key.replace(/^\/+/, "");
  if (!normalized || normalized.includes("\0")) {
    throw new Error("Invalid object key");
  }
  const segments = normalized.split("/");
  for (const segment of segments) {
    if (!segment || segment === "." || segment === ".." || !SAFE_KEY_SEGMENT.test(segment)) {
      throw new Error("Invalid object key segment");
    }
  }
  return normalized;
}

export function inferContentTypeFromKey(key: string): string {
  const ext = path.extname(key).toLowerCase();
  switch (ext) {
    case ".webp":
      return "image/webp";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".gif":
      return "image/gif";
    case ".mp4":
      return "video/mp4";
    default:
      return "application/octet-stream";
  }
}

export class LocalDiskStorageAdapter implements ObjectStorageAdapter {
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
  }

  private resolveSafePath(rawKey: string): { key: string; filePath: string } {
    const key = assertSafeObjectKey(rawKey);
    const filePath = path.resolve(this.baseDir, key);
    const relative = path.relative(this.baseDir, filePath);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error("Object path escapes storage directory");
    }
    return { key, filePath };
  }

  async putObject(input: PutObjectInput): Promise<PutObjectResult> {
    const { key, filePath } = this.resolveSafePath(input.key);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, input.body);
    return {
      key,
      publicUrl: `/api/media/${key}`,
    };
  }

  async deleteObject(rawKey: string): Promise<void> {
    const { filePath } = this.resolveSafePath(rawKey);
    try {
      await fs.unlink(filePath);
    } catch (err: unknown) {
      if (isNodeErrorWithCode(err, "ENOENT")) {
        return;
      }
      throw err;
    }
  }

  async getObject(rawKey: string): Promise<StoredObject | null> {
    let resolved: { key: string; filePath: string };
    try {
      resolved = this.resolveSafePath(rawKey);
    } catch {
      return null;
    }
    try {
      const body = await fs.readFile(resolved.filePath);
      return {
        body,
        contentType: inferContentTypeFromKey(resolved.key),
      };
    } catch (err: unknown) {
      if (isNodeErrorWithCode(err, "ENOENT")) {
        return null;
      }
      throw err;
    }
  }
}

export class S3StorageAdapter implements ObjectStorageAdapter {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicBaseUrl: string;

  constructor(config: Extract<StorageConfig, { kind: "s3" }>) {
    this.bucket = config.bucket;
    this.publicBaseUrl = config.publicBaseUrl.replace(/\/+$/, "");
    this.client = new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      forcePathStyle: config.forcePathStyle,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  async putObject(input: PutObjectInput): Promise<PutObjectResult> {
    const key = assertSafeObjectKey(input.key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: input.body,
        ContentType: input.contentType,
      })
    );
    return {
      key,
      publicUrl: `${this.publicBaseUrl}/${key}`,
    };
  }

  async deleteObject(rawKey: string): Promise<void> {
    const key = assertSafeObjectKey(rawKey);
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key,
      })
    );
  }

  async getObject(rawKey: string): Promise<StoredObject | null> {
    let key: string;
    try {
      key = assertSafeObjectKey(rawKey);
    } catch {
      return null;
    }
    try {
      const res = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
        })
      );
      if (!res.Body) {
        return null;
      }
      const bytes = await res.Body.transformToByteArray();
      return {
        body: Buffer.from(bytes),
        contentType: res.ContentType ?? inferContentTypeFromKey(key),
      };
    } catch {
      return null;
    }
  }
}

function isNodeErrorWithCode(err: unknown, code: string): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === code
  );
}

export function createStorageAdapter(config?: StorageConfig): ObjectStorageAdapter {
  const resolved = config ?? parseEnv().storage;
  switch (resolved.kind) {
    case "local":
      return new LocalDiskStorageAdapter(resolved.localStorageDir);
    case "s3":
      return new S3StorageAdapter(resolved);
    default: {
      const _exhaustive: never = resolved;
      return _exhaustive;
    }
  }
}

const globalForStorage = globalThis as {
  __sheepfishStorage?: ObjectStorageAdapter;
};

export function getStorageAdapter(): ObjectStorageAdapter {
  if (!globalForStorage.__sheepfishStorage) {
    globalForStorage.__sheepfishStorage = createStorageAdapter();
  }
  return globalForStorage.__sheepfishStorage;
}
