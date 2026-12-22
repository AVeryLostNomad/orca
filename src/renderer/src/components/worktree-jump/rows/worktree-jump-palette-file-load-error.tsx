import type React from 'react'
import {
  parseQuickOpenInstallRgGuidance,
  QuickOpenInstallRgGuidance
} from '@/components/file-actions/quick-open/quick-open-install-rg-guidance'

export function FileModeLoadError({ error }: { error: string }): React.JSX.Element {
  const guidance = parseQuickOpenInstallRgGuidance(error)
  return guidance ? (
    <QuickOpenInstallRgGuidance
      reason={guidance.reason}
      command={guidance.command}
      guidance={guidance.guidance}
    />
  ) : (
    <div className="py-6 px-4 text-center text-sm text-muted-foreground whitespace-pre-wrap">
      {error}
    </div>
  )
}
