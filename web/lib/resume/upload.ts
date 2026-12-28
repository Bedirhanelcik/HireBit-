/**
 * Upload validation and storage-path construction.
 *
 * Pure, so the rules are unit tested directly. The path shape is load-bearing:
 * the storage policies in `0008_storage.sql` match on the FIRST path segment
 * being the owner's uid, so a path built any other way is refused by the
 * database rather than silently landing somewhere readable.
 */

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Kept in step with the bucket's `allowed_mime_types` and the extractor. */
export const ACCEPTED = [
  { extension: ".pdf", mime: "application/pdf" },
  {
    extension: ".docx",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
] as const;

/**
 * For the file input's `accept`. Lists extensions AND MIME types because
 * browsers disagree about which they honour.
 *
 * Typed as `string` rather than inferred: `ACCEPTED` is `as const`, so mapping
 * it produces unions of literal types that will not concatenate with each other.
 */
export const ACCEPT_ATTRIBUTE: string = [
  ...ACCEPTED.map((a) => a.extension as string),
  ...ACCEPTED.map((a) => a.mime as string),
].join(",");

export type UploadRejection =
  | { code: "no_file"; message: string }
  | { code: "file_too_large"; message: string }
  | { code: "unsupported_file_type"; message: string };

export type UploadValidation =
  | { ok: true; extension: string; safeName: string }
  | { ok: false } & UploadRejection;

/**
 * Validates a file before anything is read or stored.
 *
 * The extension is trusted over the browser-reported MIME type, because that
 * type is unreliable (Windows reports DOCX as `application/zip`, some browsers
 * send `application/octet-stream`) and because the extractor dispatches on the
 * extension anyway. The real content check happens there: a renamed file is
 * caught by its signature, not by this function.
 */
export function validateUpload(file: { name: string; size: number } | null): UploadValidation {
  if (!file || !file.name || file.size === 0) {
    return { ok: false, code: "no_file", message: "Bir PDF ya da DOCX dosyası seç." };
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      code: "file_too_large",
      message: `Bu dosya ${(file.size / 1_048_576).toFixed(1)} MB. Sınır ${
        MAX_UPLOAD_BYTES / 1_048_576
      } MB.`,
    };
  }

  const lower = file.name.toLowerCase();
  const match = ACCEPTED.find((a) => lower.endsWith(a.extension));

  if (!match) {
    return {
      ok: false,
      code: "unsupported_file_type",
      message: "Yalnızca PDF ve DOCX dosyaları olur. CV'ni bu biçimlerden birine aktar.",
    };
  }

  return { ok: true, extension: match.extension, safeName: sanitizeFileName(file.name) };
}

/**
 * A job posting file also accepts plain text. Postings go straight to the AI
 * service (which reads .txt) and are never put in the storage bucket, so the
 * bucket's PDF/DOCX-only MIME list does not apply to them.
 */
export const JOB_ACCEPT_ATTRIBUTE = ".pdf,.docx,.txt,text/plain";

export function validateJobUpload(file: { name: string; size: number } | null): UploadValidation {
  if (file && file.size > 0 && file.size <= MAX_UPLOAD_BYTES && file.name.toLowerCase().endsWith(".txt")) {
    return { ok: true, extension: ".txt", safeName: sanitizeFileName(file.name) };
  }
  const checked = validateUpload(file);
  if (!checked.ok && checked.code === "unsupported_file_type") {
    return { ...checked, message: "İlan dosyası PDF, DOCX veya TXT olmalı." };
  }
  return checked;
}

/**
 * Strips everything that could change where a file lands or how it is served.
 *
 * Path separators and `..` are removed because the object key is built by
 * concatenation; control characters and non-ASCII are folded because the
 * storage API and the eventual Content-Disposition header both handle them
 * inconsistently. The original name is kept separately in
 * `resumes.source_file_name` for display, so nothing user-visible is lost.
 */
export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "resume";
  const folded = base
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[.-]+/, "")
    .slice(0, 120);
  return folded || "resume";
}

/**
 * Builds the object key for a user's upload.
 *
 * `{userId}/{timestamp}-{name}` — the leading uid is what the storage policies
 * match on, and the timestamp keeps re-uploads of the same filename from
 * overwriting each other (versions are immutable, so the file behind an old
 * version must stay readable).
 */
export function buildStoragePath(userId: string, fileName: string, now = new Date()): string {
  return `${userId}/${now.getTime()}-${sanitizeFileName(fileName)}`;
}

/** Guest uploads live under a token-scoped prefix with no storage policy. */
export function buildGuestStoragePath(guestToken: string, fileName: string, now = new Date()): string {
  return `guest/${guestToken}/${now.getTime()}-${sanitizeFileName(fileName)}`;
}
