import { URI } from 'monaco-editor/esm/vs/base/common/uri.js'
import { describe, expect, it } from 'vitest'
import { workingDocumentModelUri } from '@/components/editor/working-document-model-uri'
import { getWorkingDocumentId } from '@/store/slices/editor/working-document'
import { JsoncAwareJSONWorker } from './jsonc-aware-json-worker-class'

const TEXT = '{\n  // comment\n  "a": 1,\n}\n'
const TRAILING_COMMA = 519
const COMMENT_NOT_PERMITTED = 521

function documentUri(filePath: string): string {
  const id = getWorkingDocumentId(
    { executionHostId: 'local', runtimeEnvironmentId: null },
    filePath
  )
  return workingDocumentModelUri(URI, id, filePath).toString()
}

async function syntaxDiagnostics(
  uri: string
): Promise<[code: number | string | undefined, severity: number | undefined][]> {
  const worker = new JsoncAwareJSONWorker(
    { getMirrorModels: () => [{ uri: { toString: () => uri }, version: 1, getValue: () => TEXT }] },
    {
      languageId: 'json',
      enableSchemaRequest: false,
      languageSettings: { comments: 'error', trailingCommas: 'error' }
    }
  )
  const diagnostics = await worker.doValidation(uri)
  return diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.severity])
}

describe('JsoncAwareJSONWorker', () => {
  it.each([
    'file:///repo/wrangler.JSONC',
    'vscode-remote://0123456789abcdef/home/me/tsconfig.json',
    'file:///c%3A/repo/jsconfig.base.json',
    'file:///repo/tsconfig-build.json',
    'file:///repo/.vscode/settings.json',
    'file:///repo/.devcontainer/devcontainer.json',
    'file:///repo/.devcontainer.json',
    'file:///repo/.eslintrc.json',
    'file:///repo/.eslintrc',
    'file:///repo/.babelrc',
    'file:///repo/babel.config.json',
    'file:///repo/.jshintrc',
    'file:///repo/typedoc.json',
    'diff-section:26b2614a%3A%3A/home/me/repo%3Aunstaged%3Aapps/web/tsconfig.json%3A0%3Amodified',
    documentUri('/home/me/repo/tsconfig.json'),
    documentUri('/home/me/repo/.vscode/settings.json'),
    documentUri('C:\\Users\\me\\repo\\tsconfig.json')
  ])('ignores comments and warns on trailing commas in %s', async (uri) => {
    expect(await syntaxDiagnostics(uri)).toEqual([[TRAILING_COMMA, 2]])
  })

  it.each([
    'file:///repo/package.json',
    'file:///repo/mytsconfig.json',
    'file:///repo/a.jsonc.json',
    'file:///repo/.claude/settings.json',
    'file:///repo/keybindings.json',
    'diff-section:26b2614a%3A%3A/home/me/project.jsonc%3Aunstaged%3Apackage.json%3A0%3Amodified',
    documentUri('/home/me/project.jsonc/package.json')
  ])('keeps strict JSON errors in %s', async (uri) => {
    expect(await syntaxDiagnostics(uri)).toEqual([
      [TRAILING_COMMA, 1],
      [COMMENT_NOT_PERMITTED, 1]
    ])
  })
})
