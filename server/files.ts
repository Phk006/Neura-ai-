import { randomUUID } from "node:crypto";
import type { Db } from "./repos";
import { insertFile } from "./repos";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_TEXT = 500_000;

const TYPES = {
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;
type Ext = keyof typeof TYPES;

export class FileValidationError extends Error {}

export function sanitizeFilename(name: string) {
  const base = name.split(/[\\/]/).pop() ?? "file";
  return base.replace(/[^\w.\- ()]/g, "_").replace(/\s+/g, " ").trim().slice(0, 120) || "file";
}

/** Validate by extension AND content signature (magic bytes / text sanity). */
export function detectType(filename: string, buf: Buffer): Ext {
  const ext = filename.toLowerCase().split(".").pop() as Ext;
  if (!(ext in TYPES)) throw new FileValidationError("Unsupported file type. Upload PDF, TXT, DOCX or CSV.");
  if (buf.length === 0) throw new FileValidationError("The file is empty.");
  if (buf.length > MAX_FILE_BYTES) throw new FileValidationError("Files must be 10 MB or smaller.");
  if (ext === "pdf" && buf.subarray(0, 5).toString("latin1") !== "%PDF-") throw new FileValidationError("This is not a valid PDF file.");
  if (ext === "docx" && !(buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04)) {
    throw new FileValidationError("This is not a valid DOCX file.");
  }
  if ((ext === "txt" || ext === "csv") && buf.subarray(0, 8192).includes(0)) {
    throw new FileValidationError("Text files must not contain binary data.");
  }
  return ext;
}

async function extract(ext: Ext, buf: Buffer): Promise<string> {
  if (ext === "pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const { text } = await extractText(pdf, { mergePages: true });
    return Array.isArray(text) ? text.join("\n\n") : text;
  }
  if (ext === "docx") {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.extractRawText({ buffer: buf });
    return value;
  }
  return buf.toString("utf8").replace(/^\uFEFF/, "");
}

export async function storeUpload(db: Db, originalName: string, buf: Buffer) {
  const filename = sanitizeFilename(originalName);
  const ext = detectType(filename, buf);
  const mime = TYPES[ext];
  const storagePath = `${db.user.id}/${randomUUID()}-${filename}`;

  const up = await db.sb.storage.from("user-files").upload(storagePath, buf, { contentType: mime, upsert: false });
  if (up.error) throw new Error(`Storage upload failed: ${up.error.message}`);

  let text: string | null = null;
  let error: string | null = null;
  try {
    text = (await extract(ext, buf)).replace(/\u0000/g, "").trim();
    if (!text) error = "No extractable text (the document may be scanned images).";
  } catch (e) {
    error = `Text extraction failed: ${(e as Error).message}`.slice(0, 500);
  }
  const stored = text ? text.slice(0, MAX_TEXT) : null;
  return insertFile(db, {
    filename,
    mime_type: mime,
    size_bytes: buf.length,
    storage_path: storagePath,
    extracted_text: stored,
    text_length: stored?.length ?? 0,
    status: stored ? "ready" : "failed",
    error,
  });
}
