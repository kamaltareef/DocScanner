import type { ComponentType, SVGProps } from 'react'
import { CompressIcon, DocumentsIcon, ImagesIcon, MergeIcon, SplitIcon, WordIcon } from '../../components/icons'

export type ToolInfo = {
  slug: string
  /** Key under `tools.` in the translation files, with `.title` and `.description`. */
  key: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
}

export const TOOLS: ToolInfo[] = [
  { slug: 'images-to-pdf', key: 'imagesToPdf', icon: DocumentsIcon },
  { slug: 'word-to-pdf', key: 'wordToPdf', icon: WordIcon },
  { slug: 'pdf-to-images', key: 'pdfToImages', icon: ImagesIcon },
  { slug: 'merge', key: 'merge', icon: MergeIcon },
  { slug: 'split', key: 'split', icon: SplitIcon },
  { slug: 'compress', key: 'compress', icon: CompressIcon },
]
