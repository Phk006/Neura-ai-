import { describe, expect, it } from "vitest";
import { detectType, FileValidationError, MAX_FILE_BYTES, sanitizeFilename } from "./files";

describe("file validation", () => {
  it("accepts supported file signatures and text formats", () => {
    expect(detectType("report.pdf", Buffer.from("%PDF-1.7\nbody"))).toBe("pdf");
    expect(detectType("notes.txt", Buffer.from("plain text"))).toBe("txt");
    expect(detectType("rows.csv", Buffer.from("name,value\nitem,1"))).toBe("csv");
    expect(detectType("document.docx", Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14]))).toBe("docx");
  });

  it("rejects unsupported, empty, malformed, binary, and oversized uploads", () => {
    expect(() => detectType("image.png", Buffer.from("data"))).toThrow(FileValidationError);
    expect(() => detectType("empty.txt", Buffer.alloc(0))).toThrow("The file is empty.");
    expect(() => detectType("report.pdf", Buffer.from("not a pdf"))).toThrow("valid PDF");
    expect(() => detectType("document.docx", Buffer.from("not a zip"))).toThrow("valid DOCX");
    expect(() => detectType("notes.txt", Buffer.from([0x74, 0x00, 0x78]))).toThrow("binary data");
    expect(() => detectType("large.csv", Buffer.alloc(MAX_FILE_BYTES + 1))).toThrow("10 MB or smaller");
  });

  it("sanitizes paths and unsafe characters while bounding filenames", () => {
    expect(sanitizeFilename("../folder/report?.txt")).toBe("report_.txt");
    expect(sanitizeFilename("   ")).toBe("file");
    expect(sanitizeFilename("a".repeat(200))).toHaveLength(120);
  });
});
