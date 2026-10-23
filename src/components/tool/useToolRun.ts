import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorMessageKey } from '../../lib/errors'
import type { OutputFile } from '../../lib/files'

export type RunState =
  | { status: 'idle' }
  | { status: 'running'; done: number; total: number }
  | { status: 'done'; outputs: OutputFile[] }
  | { status: 'error'; message: string }

/** Tracks progress, result and errors for one conversion. */
export function useToolRun() {
  const { t } = useTranslation()
  const [state, setState] = useState<RunState>({ status: 'idle' })

  const run = async (task: (onProgress: (done: number, total: number) => void) => Promise<OutputFile[]>) => {
    setState({ status: 'running', done: 0, total: 0 })
    try {
      const outputs = await task((done, total) => setState({ status: 'running', done, total }))
      setState({ status: 'done', outputs })
    } catch (e) {
      console.error(e)
      setState({ status: 'error', message: t(errorMessageKey(e)) })
    }
  }

  return { state, run, reset: () => setState({ status: 'idle' }) }
}
