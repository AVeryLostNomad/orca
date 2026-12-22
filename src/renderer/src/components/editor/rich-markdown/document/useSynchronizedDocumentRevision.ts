import { useCallback, useRef, useState, type MutableRefObject } from 'react'

/** The working-document revision the ProseMirror doc last synchronized from. */
export function useSynchronizedDocumentRevision(documentRevision: number): {
  revision: number
  revisionRef: MutableRefObject<number>
  markSynchronized: () => void
} {
  const revisionRef = useRef(documentRevision)
  const [revision, setRevision] = useState(documentRevision)
  const markSynchronized = useCallback(() => {
    revisionRef.current = documentRevision
    setRevision((current) => (current === documentRevision ? current : documentRevision))
  }, [documentRevision])
  return { revision, revisionRef, markSynchronized }
}
