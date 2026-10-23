import { useEffect, useState } from 'react'

/** A temporary URL for showing a Blob in <img>, freed when the component unmounts. */
export function useObjectUrl(blob: Blob | null) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!blob) return
    const u = URL.createObjectURL(blob)
    // Syncing with an external resource (the browser's blob URL), so state is set here.
    // oxlint-disable-next-line react/set-state-in-effect
    setUrl(u)
    return () => {
      URL.revokeObjectURL(u)
      setUrl(null)
    }
  }, [blob])

  return url
}
