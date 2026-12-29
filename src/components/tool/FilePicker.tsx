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
        className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-400 bg-white px-4 py-6 font-medium text-brand-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-brand-100 dark:hover:bg-slate-800"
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
