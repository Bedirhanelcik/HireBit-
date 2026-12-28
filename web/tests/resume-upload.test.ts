import { describe, expect, it } from "vitest";

import {
  MAX_UPLOAD_BYTES,
  buildGuestStoragePath,
  buildStoragePath,
  sanitizeFileName,
  validateJobUpload,
  validateUpload,
} from "@/lib/resume/upload";

describe("validateJobUpload", () => {
  it("accepts a .txt posting as well as PDF and DOCX", () => {
    expect(validateJobUpload({ name: "ilan.TXT", size: 500 })).toMatchObject({ ok: true, extension: ".txt" });
    expect(validateJobUpload({ name: "ilan.docx", size: 500 }).ok).toBe(true);
  });

  it("still rejects empty, oversized and other files", () => {
    expect(validateJobUpload({ name: "ilan.txt", size: 0 })).toMatchObject({ code: "no_file" });
    expect(validateJobUpload({ name: "ilan.txt", size: MAX_UPLOAD_BYTES + 1 })).toMatchObject({ code: "file_too_large" });
    expect(validateJobUpload({ name: "ilan.exe", size: 500 })).toMatchObject({ code: "unsupported_file_type" });
  });

  it("does not widen resume uploads", () => {
    expect(validateUpload({ name: "cv.txt", size: 500 }).ok).toBe(false);
  });
});

describe("validateUpload", () => {
  it("accepts a PDF and a DOCX", () => {
    expect(validateUpload({ name: "cv.pdf", size: 1000 }).ok).toBe(true);
    expect(validateUpload({ name: "cv.docx", size: 1000 }).ok).toBe(true);
  });

  it("is case insensitive about the extension", () => {
    expect(validateUpload({ name: "CV.PDF", size: 1000 }).ok).toBe(true);
  });

  it("rejects a missing or empty file", () => {
    expect(validateUpload(null)).toMatchObject({ ok: false, code: "no_file" });
    expect(validateUpload({ name: "cv.pdf", size: 0 })).toMatchObject({ code: "no_file" });
  });

  it("rejects an oversized file and says the actual size", () => {
    const result = validateUpload({ name: "cv.pdf", size: MAX_UPLOAD_BYTES + 1 });
    expect(result).toMatchObject({ ok: false, code: "file_too_large" });
    if (!result.ok) expect(result.message).toContain("10 MB");
  });

  it("rejects other formats with advice", () => {
    const result = validateUpload({ name: "cv.pages", size: 1000 });
    expect(result).toMatchObject({ ok: false, code: "unsupported_file_type" });
    if (!result.ok) expect(result.message).toContain("PDF");
  });

  it("rejects a legacy .doc", () => {
    expect(validateUpload({ name: "cv.doc", size: 1000 })).toMatchObject({
      code: "unsupported_file_type",
    });
  });
});

describe("sanitizeFileName", () => {
  it("strips path separators", () => {
    // The object key is built by concatenation, so a separator here would
    // change where the file lands.
    expect(sanitizeFileName("../../etc/passwd.pdf")).toBe("passwd.pdf");
    // String.raw keeps the backslashes literal, so this is a real Windows
    // path rather than a string whose escapes collapsed into nothing.
    expect(sanitizeFileName(String.raw`C:\Users\me\cv.pdf`)).toBe("cv.pdf");
  });

  it("folds diacritics rather than dropping the name", () => {
    expect(sanitizeFileName("özgeçmiş.pdf")).toBe("ozgecmis.pdf");
  });

  it("replaces characters the storage API handles inconsistently", () => {
    expect(sanitizeFileName("my resume (final)!.pdf")).toBe("my-resume-final-.pdf");
  });

  it("never returns an empty name", () => {
    expect(sanitizeFileName("")).toBe("resume");
    expect(sanitizeFileName("...")).toBe("resume");
    expect(sanitizeFileName("///")).toBe("resume");
  });

  it("bounds the length", () => {
    expect(sanitizeFileName("a".repeat(500) + ".pdf").length).toBeLessThanOrEqual(120);
  });
});

describe("storage paths", () => {
  const userId = "11111111-2222-3333-4444-555555555555";

  it("puts the owner's id first, which is what the storage policy matches on", () => {
    const path = buildStoragePath(userId, "cv.pdf", new Date(1700000000000));
    expect(path.split("/")[0]).toBe(userId);
    expect(path).toBe(`${userId}/1700000000000-cv.pdf`);
  });

  it("keeps re-uploads of the same name from colliding", () => {
    // Versions are immutable, so the file behind an old version must survive.
    const first = buildStoragePath(userId, "cv.pdf", new Date(1));
    const second = buildStoragePath(userId, "cv.pdf", new Date(2));
    expect(first).not.toBe(second);
  });

  it("sanitises the name inside the path", () => {
    const path = buildStoragePath(userId, "../evil.pdf", new Date(1));
    expect(path).toBe(`${userId}/1-evil.pdf`);
    expect(path).not.toContain("..");
  });

  it("scopes a guest upload under its token", () => {
    const token = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const path = buildGuestStoragePath(token, "cv.pdf", new Date(5));
    // No storage policy covers this prefix: guest files are service-role only.
    expect(path).toBe(`guest/${token}/5-cv.pdf`);
  });
});
