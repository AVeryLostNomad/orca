import { defineFixture } from '../../../../component-fixtures/component-fixture'
import IpynbViewer from './IpynbViewer'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'

const NOTEBOOK_PATH = '/fixture/project/notebooks/images.ipynb'
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: an opaque id; the store holds no such document.
const DOCUMENT_ID = 'notebook-document' as WorkingDocumentId
const ATTACHED_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAIAAADYYG7QAAAAa0lEQVR42u3YoRGAMBBFwauComiTQsHiwpDPEbGZU1Erck+ktmNfagoICAgI6DXovJ2Z+wwopRniqlkTAGU1s6C4JgZqe92PQJ27NgY1b74O6ZAO6ZAO6ZAO6ZAO6ZAOfdohvx9AQEBAv88FbSgekUbcSnAAAAAASUVORK5CYII='
const svg = (fill: string, label: string): string =>
  btoa(
    `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" rx="10" fill="${fill}"/><text x="24" y="31" font-family="sans-serif" font-size="20" font-weight="700" fill="#fff" text-anchor="middle">${label}</text></svg>`
  )
const FILES: Record<string, string> = {
  '/fixture/project/assets/stop.png': svg('#dc2626', '!'),
  '/fixture/project/assets/info.png': svg('#2563eb', 'i')
}
const notebook = JSON.stringify({
  nbformat: 4,
  nbformat_minor: 5,
  metadata: { language_info: { name: 'python' } },
  cells: [
    {
      id: 'relative',
      cell_type: 'markdown',
      metadata: {},
      source: ['Markdown image, relative path:\n', '\n', '![info](../assets/info.png)']
    },
    {
      id: 'html',
      cell_type: 'markdown',
      metadata: {},
      source: [
        'Raw HTML image, relative path:\n',
        '\n',
        '<img src="../assets/stop.png" width="48">'
      ]
    },
    {
      id: 'attachment',
      cell_type: 'markdown',
      metadata: {},
      source: ['Cell attachment:\n', '\n', '![pasted](attachment:pic.png)'],
      attachments: { 'pic.png': { 'image/png': ATTACHED_PNG } }
    }
  ]
})

export const markdownImages = defineFixture({
  width: 640,
  setup: () => {
    Object.assign(window.api.fs, {
      readFile: ({ filePath }: { filePath: string }) =>
        FILES[filePath]
          ? Promise.resolve({ content: FILES[filePath], isBinary: true, mimeType: 'image/svg+xml' })
          : Promise.reject(new Error('not found'))
    })
  },
  render: () => (
    <div className="h-[460px] bg-background">
      <IpynbViewer
        content={notebook}
        fileId={NOTEBOOK_PATH}
        filePath={NOTEBOOK_PATH}
        worktreeId="fixture-worktree"
        scrollCacheKey="fixture"
        onContentChange={() => {}}
        workingDocumentId={DOCUMENT_ID}
        documentRevision={0}
        onSave={() => Promise.resolve(true)}
      />
    </div>
  )
})
