import { zipSync } from 'fflate'

export type OutputFile = { name: string; blob: Blob }

/** "report.pdf" → "report" */
export function baseName(fileName: string) {
  const dot = fileName.lastIndexOf('.')
  return dot > 0 ? fileName.slice(0, dot) : fileName
}

/** Cleans a name the user typed so it is valid on Windows, Android and iOS. */
export function safeFileName(name: string, fallback: string) {
  const cleaned = name
    // Control characters are invalid in file names, so matching them is intended.
    // oxlint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .trim()
    .replace(/[. ]+$/, '')
  return cleaned || fallback
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function timestamp() {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`
}

export function downloadFile({ name, blob }: OutputFile) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Give the browser time to start the download before freeing the memory.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

function toFiles(outputs: OutputFile[]) {
  return outputs.map(({ name, blob }) => new File([blob], name, { type: blob.type }))
}

/** True when the system share sheet can take these files (mostly phones). */
export function canShareFiles(outputs: OutputFile[]) {
  return typeof navigator.canShare === 'function' && navigator.canShare({ files: toFiles(outputs) })
}

/** Opens the share sheet. Resolves false if the user cancelled. */
export async function shareFiles(outputs: OutputFile[]) {
  try {
    await navigator.share({ files: toFiles(outputs) })
    return true
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return false
    throw e
  }
}

export async function zipFiles(outputs: OutputFile[], zipName: string): Promise<OutputFile> {
  const entries: Record<string, Uint8Array> = {}
  for (const { name, blob } of outputs) {
    // Two source files with the same name would overwrite each other: number the repeats.
    let entry = name
    for (let n = 2; entry in entries; n++) entry = `${baseName(name)} (${n})${name.slice(baseName(name).length)}`
    // Images and PDFs are already compressed, so just store them.
    entries[entry] = new Uint8Array(await blob.arrayBuffer())
  }
  const zipped = zipSync(entries, { level: 0 })
  return { name: zipName, blob: new Blob([zipped as BlobPart], { type: 'application/zip' }) }
}
