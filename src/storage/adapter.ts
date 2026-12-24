import fs from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { parseEnv, type StorageConfig } from "@/lib/env";

export type SafeObjectKey = string & { readonly __brand: "SafeObjectKey" };

export interface PutObjectInput {
  key: string;
  body: Buffer;
  contentType: string;
}

export interface PutObjectResult {
  key: SafeObjectKey;
  publicUrl: string;
}

export interface ByteRange {
  start: number;
  end: number;
}

export interface StoredObjectMeta {
  sizeBytes: number;
  contentType: string;
}

export interface StoredObject {
  body: Buffer;
  contentType: string;
}

export interface ObjectStorageAdapter {
  putObject(input: PutObjectInput): Promise<PutObjectResult>;
  deleteObject(key: string): Promise<void>;
  headObject(key: string): Promise<StoredObjectMeta | null>;
  getObject(key: string, options?: { range?: ByteRange }): Promise<StoredObject | null>;
}

const SAFE_KEY_SEGMENT = /^[a-zA-Z0-9._-]+$/;
const MAX_KEY_LENGTH = 255;
const MAX_SEGMENT_LENGTH = 128;

export function assertSafeObjectKey(key: string): SafeObjectKey {
  const normalized = key.replace(/^\/+/, "");
  if (!normalized || normalized.length > MAX_KEY_LENGTH || normalized.includes("\0")) {
    throw new Error("Invalid object key");
  }
  const segments = normalized.split("/");
  for (const segment of segments) {
    if (
      !segment ||
      segment.length > MAX_SEGMENT_LENGTH ||
      segment === "." ||
      segment === ".." ||
      !SAFE_KEY_SEGMENT.test(segment)
    ) {
      throw new Error("Invalid object key segment");
    }
  }
  return normalized as SafeObjectKey;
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

const NOT_FOUND_FS_CODES = new Set(["ENOENT", "EISDIR", "ENOTDIR", "ENAMETOOLONG"]);

function getErrorCode(err: unknown): string | null {
  if (typeof err === "object" && err !== null && "code" in err && typeof err.code === "string") {
    return err.code;
  }
  return null;
}

function isS3NotFoundError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  if ("name" in err && (err.name === "NoSuchKey" || err.name === "NotFound")) {
    return true;
  }
  if (
    "$metadata" in err &&
    typeof err.$metadata === "object" &&
    err.$metadata !== null &&
    "httpStatusCode" in err.$metadata &&
    err.$metadata.httpStatusCode === 404
  ) {
    return true;
  }
  return false;
}

export class LocalDiskStorageAdapter implements ObjectStorageAdapter {
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
  }

  private resolveSafePath(rawKey: string): { key: SafeObjectKey; filePath: string } {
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
      if (getErrorCode(err) === "ENOENT") {
        return;
      }
      throw err;
    }
  }

  async headObject(rawKey: string): Promise<StoredObjectMeta | null> {
    let resolved: { key: SafeObjectKey; filePath: string };
    try {
      resolved = this.resolveSafePath(rawKey);
    } catch {
      return null;
    }
    try {
      const stat = await fs.stat(resolved.filePath);
      if (!stat.isFile()) {
        return null;
      }
      return {
        sizeBytes: stat.size,
        contentType: inferContentTypeFromKey(resolved.key),
      };
    } catch (err: unknown) {
      const code = getErrorCode(err);
      if (code && NOT_FOUND_FS_CODES.has(code)) {
        return null;
      }
      throw err;
    }
  }

  async getObject(
    rawKey: string,
    options?: { range?: ByteRange }
  ): Promise<StoredObject | null> {
    let resolved: { key: SafeObjectKey; filePath: string };
    try {
      resolved = this.resolveSafePath(rawKey);
    } catch {
      return null;
    }
    try {
      if (options?.range) {
        const length = options.range.end - options.range.start + 1;
        if (length <= 0) {
          return {
            body: Buffer.alloc(0),
            contentType: inferContentTypeFromKey(resolved.key),
          };
        }
        const handle = await fs.open(resolved.filePath, "r");
        try {
          const buffer = Buffer.alloc(length);
          const { bytesRead } = await handle.read(buffer, 0, length, options.range.start);
          return {
            body: bytesRead === length ? buffer : buffer.subarray(0, bytesRead),
            contentType: inferContentTypeFromKey(resolved.key),
          };
        } finally {
          await handle.close();
        }
      }
      const body = await fs.readFile(resolved.filePath);
      return {
        body,
        contentType: inferContentTypeFromKey(resolved.key),
      };
    } catch (err: unknown) {
      const code = getErrorCode(err);
      if (code && NOT_FOUND_FS_CODES.has(code)) {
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

  async headObject(rawKey: string): Promise<StoredObjectMeta | null> {
    let key: SafeObjectKey;
    try {
      key = assertSafeObjectKey(rawKey);
    } catch {
      return null;
    }
    try {
      const res = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        })
      );
      if (typeof res.ContentLength !== "number" || res.ContentLength < 0) {
        return null;
      }
      return {
        sizeBytes: res.ContentLength,
        contentType: res.ContentType ?? inferContentTypeFromKey(key),
      };
    } catch (err: unknown) {
      if (isS3NotFoundError(err)) {
        return null;
      }
      throw err;
    }
  }

  async getObject(
    rawKey: string,
    options?: { range?: ByteRange }
  ): Promise<StoredObject | null> {
    let key: SafeObjectKey;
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
          ...(options?.range
            ? { Range: `bytes=${options.range.start}-${options.range.end}` }
            : {}),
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
    } catch (err: unknown) {
      if (isS3NotFoundError(err)) {
        return null;
      }
      throw err;
    }
  }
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
