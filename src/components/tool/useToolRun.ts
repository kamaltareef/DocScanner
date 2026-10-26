import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorMessageKey } from '../../lib/errors'
import type { OutputFile } from '../../lib/files'

export type RunState =
  | { status: 'idle' }
  | { status: 'running'; done: number; total: number; file?: { index: number; count: number } }
  | { status: 'done'; outputs: OutputFile[]; failed?: string[] }
  | { status: 'error'; message: string }

type Progress = (done: number, total: number) => void

/** Tracks progress, result and errors for one conversion. */
export function useToolRun() {
  const { t } = useTranslation()
  const [state, setState] = useState<RunState>({ status: 'idle' })

  const run = async (task: (onProgress: Progress) => Promise<OutputFile[]>) => {
    setState({ status: 'running', done: 0, total: 0 })
    try {
      const outputs = await task((done, total) => setState({ status: 'running', done, total }))
      setState({ status: 'done', outputs })
    } catch (e) {
      console.error(e)
      setState({ status: 'error', message: t(errorMessageKey(e)) })
    }
  }

  /**
   * Converts several files one after another with the same settings. A file
   * that fails is skipped and named in the result; only if every file fails
   * is the run an error.
   */
  const runEach = async (files: File[], task: (file: File, onProgress: Progress) => Promise<OutputFile[]>) => {
    const count = files.length
    setState({ status: 'running', done: 0, total: 0, file: { index: 1, count } })
    const outputs: OutputFile[] = []
    const failed: string[] = []
    let firstError: unknown
    for (const [i, file] of files.entries()) {
      const at = { index: i + 1, count }
      setState({ status: 'running', done: 0, total: 0, file: at })
      try {
        outputs.push(...(await task(file, (done, total) => setState({ status: 'running', done, total, file: at }))))
      } catch (e) {
        console.error(e)
        failed.push(file.name)
        firstError ??= e
      }
    }
    if (outputs.length === 0) setState({ status: 'error', message: t(errorMessageKey(firstError)) })
    else setState({ status: 'done', outputs, failed })
  }

  return { state, run, runEach, reset: () => setState({ status: 'idle' }) }
}
