import { useRef } from 'react'
import { ImportIcon } from '../icons'

export const PDF_ACCEPT = 'application/pdf,.pdf'
export const IMAGE_ACCEPT = 'image/*'
export const WORD_ACCEPT = '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document'
export const POWERPOINT_ACCEPT = '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation'

export function FilePicker({
  label,
  accept,
  multiple = false,
  onFiles,
}: {
  label: string
  accept: string
  multiple?: boolean
  onFiles: (files: File[]) => void
}) {
  const input = useRef<HTMLInputElement>(null)

  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand-500/50 bg-brand-50/50 px-4 py-6 font-semibold text-brand-800 hover:bg-brand-50 dark:bg-brand-800/10 dark:text-brand-100 dark:hover:bg-brand-800/20"
      >
        <ImportIcon className="size-5" />
        {label}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          // Reset so picking the same file again still fires onChange.
          e.target.value = ''
          if (files.length) onFiles(files)
        }}
      />
    </>
  )
}
