/**
 * Checks an applicant's CV by its content, not its name: PDF, Word (DOC, DOCX) or a photo (JPG, PNG).
 * No packages: only the few bytes that identify each format are read.
 */
export const MAX_CV_BYTES = 5 * 1024 * 1024

export interface CvType {
  ext: "pdf" | "doc" | "docx" | "jpg" | "png"
  mime: string
}

const TYPES: Record<CvType["ext"], string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  jpg: "image/jpeg",
  png: "image/png",
}
const ALLOWED_NAMES = /\.(pdf|docx?|jpe?g|png)$/i

function sniff(b: Buffer): CvType["ext"] | null {
  if (b.length < 100) return null
  // A PDF may have a few stray bytes first; its end marker must be there too.
  if (b.subarray(0, 1024).includes("%PDF-")) return b.includes("%%EOF") || b.includes("startxref") ? "pdf" : null
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg"
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png"
  // Word 97-2003: an OLE file holding a "WordDocument" stream (not Excel, not an installer).
  if (b.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))) {
    return b.includes(Buffer.from("WordDocument", "utf16le")) ? "doc" : null
  }
  // DOCX: a zip with a Word document inside, and no macros.
  if (b.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
    return b.includes("[Content_Types].xml") && b.includes("word/document") && !b.includes("vbaProject") ? "docx" : null
  }
  return null
}

/** The file's real type, or null when it is not an accepted CV (wrong kind, renamed or damaged). */
export function cvTypeOf(name: string, content: Buffer): CvType | null {
  if (!ALLOWED_NAMES.test(name.trim())) return null
  const ext = sniff(content)
  return ext ? { ext, mime: TYPES[ext] } : null
}

/** "CV - Ahmed Khan - Sofa Upholsterer.pdf": letters of any language, always with the real extension. */
export function cvFileName(applicant: string, job: string, ext: string): string {
  const clean = (s: string) =>
    s.normalize("NFC").replace(/[^\p{L}\p{M}\p{N} _.-]+/gu, " ").replace(/\s+/g, " ").replace(/^[ .]+|[ .]+$/g, "").slice(0, 60).trim()
  return `${["CV", clean(applicant), clean(job)].filter(Boolean).join(" - ")}.${ext}`
}
