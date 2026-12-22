// OMP writes its session file with the first reply; before a run starts, the path cannot be resumed.
export function getOmpUnwrittenSessionFieldsSourceLines(): string[] {
  return [
    'function ompUnwrittenSessionFields(run: { runGeneration?: number; waiting: boolean }): Record<string, unknown> {',
    '  // A started run already published this session; dropping it mid-turn would lose its resume link.',
    '  if ((run.runGeneration ?? 0) > 0 || run.waiting) return {}',
    '  const file = getPostSessionMetadata(true).session_file',
    '  try {',
    "    if (typeof file === 'string' && require('fs').existsSync(file)) return {}",
    '  } catch {}',
    '  return { session_id: undefined, session_file: undefined }',
    '}',
    ''
  ]
}
