import { mkdir, writeFile, unlink } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { getEnv } from "@/lib/env";

const ALLOWED_MIME = new Set([
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

export function isAllowedMime(mime: string): boolean {
  return ALLOWED_MIME.has(mime);
}

/**
 * Local filesystem storage for development.
 * Swap for object storage in production without changing call sites.
 */
export async function storeUpload(params: {
  userId: string;
  filename: string;
  mimeType: string;
  bytes: Buffer;
}): Promise<{ id: string; storagePath: string; size: number }> {
  const env = getEnv();
  if (params.bytes.length > env.FILE_MAX_SIZE_BYTES) {
    throw new Error("File exceeds size limit");
  }
  if (!isAllowedMime(params.mimeType)) {
    throw new Error("Unsupported file type");
  }

  const id = randomUUID();
  const safeName = params.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
  const dir = path.join(env.FILE_STORAGE_DIR, params.userId);
  await mkdir(dir, { recursive: true });
  const storagePath = path.join(dir, `${id}_${safeName}`);
  await writeFile(storagePath, params.bytes);
  return { id, storagePath, size: params.bytes.length };
}

export async function deleteStoredFile(storagePath: string) {
  await unlink(storagePath).catch(() => undefined);
}

/** Extract plain text for txt/md/csv; PDF/DOCX require additional parsers when enabled. */
export async function extractTextIfPossible(
  mimeType: string,
  bytes: Buffer,
): Promise<string | null> {
  if (
    mimeType === "text/plain" ||
    mimeType === "text/markdown" ||
    mimeType === "text/csv"
  ) {
    return bytes.toString("utf8").slice(0, 200_000);
  }
  return null;
}
