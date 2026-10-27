// Kept apart from the converters so screens can recognise these errors
// without loading the heavy PDF and Word libraries.

export class EncryptedPdfError extends Error {}

/** The file is not a .docx Word document (for example an old .doc file). */
export class UnsupportedWordError extends Error {}

/** The file is not a .pptx PowerPoint presentation (for example an old .ppt file). */
export class UnsupportedPowerPointError extends Error {}

/** Translation key for the message to show when a conversion fails. */
export function errorMessageKey(e: unknown) {
  if (e instanceof EncryptedPdfError) return 'tools.errors.encrypted'
  if (e instanceof UnsupportedWordError) return 'tools.errors.word'
  if (e instanceof UnsupportedPowerPointError) return 'tools.errors.powerPoint'
  return 'tools.errors.generic'
}
