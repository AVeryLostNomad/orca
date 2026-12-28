import type { Repo } from '../../../../../shared/repository/repo-types'

const avatar = {
  type: 'image',
  src: 'https://github.com/stablyai.png?size=64',
  source: 'github',
  label: 'stablyai/orca'
} as const

export const githubRepo: Repo = {
  id: 'orca',
  path: '/Users/nwparker/orca/workspaces/orca/sidebar-squashed',
  displayName: 'orca',
  badgeColor: '#8b5cf6',
  repoIcon: avatar,
  addedAt: 1,
  worktreeBaseRef: 'origin/main',
  upstream: null,
  gitRemoteIdentity: {
    canonicalKey: 'github.com/stablyai/orca',
    remoteName: 'origin',
    remoteUrl: 'git@github.com:stablyai/orca.git'
  }
}

export const forkRepo: Repo = {
  ...githubRepo,
  id: 'pi-mono',
  path: '/Users/nwparker/code/pi-mono',
  displayName: 'pi-mono',
  badgeColor: '#737373',
  repoIcon: null,
  addedAt: 2,
  upstream: { owner: 'badlogic', repo: 'pi-mono' },
  gitRemoteIdentity: {
    canonicalKey: 'github.com/nwparker/pi-mono',
    remoteName: 'origin',
    remoteUrl: 'https://github.com/nwparker/pi-mono.git'
  }
}

export const gitlabRepo: Repo = {
  id: 'infra',
  path: '/home/ubuntu/src/platform/infrastructure/terraform-modules',
  displayName: 'terraform-modules',
  badgeColor: '#14b8a6',
  repoIcon: { type: 'lucide', name: 'Server' },
  addedAt: 3,
  connectionId: 'devbox',
  worktreeBaseRef: 'origin/develop',
  gitRemoteIdentity: {
    canonicalKey: 'gitlab.acme.dev/platform/infrastructure/terraform-modules',
    remoteName: 'origin',
    remoteUrl: 'git@gitlab.acme.dev:platform/infrastructure/terraform-modules.git'
  }
}

export const folderRepo: Repo = {
  id: 'notes',
  path: '/Users/nwparker/Documents/notes',
  displayName: 'notes',
  badgeColor: '#737373',
  repoIcon: { type: 'emoji', emoji: '📝' },
  addedAt: 4,
  kind: 'folder'
}

export const longRepo: Repo = {
  id: 'long',
  path: '/Users/nwparker/orca/workspaces/orca-internal/customer-onboarding-flow-redesign-with-billing-migration',
  displayName: 'customer-onboarding-flow-redesign-with-billing-migration',
  badgeColor: '#0ea5e9',
  repoIcon: { type: 'lucide', name: 'Rocket' },
  addedAt: 5,
  worktreeBaseRef: 'origin/release/2026-11-hotfix-candidate',
  gitRemoteIdentity: {
    canonicalKey: 'github.com/stablyai/customer-onboarding-flow-redesign',
    remoteName: 'origin',
    remoteUrl: 'git@github.com:stablyai/customer-onboarding-flow-redesign.git'
  }
}

export const lettersRepo: Repo = {
  id: 'orca-internal',
  path: '/Users/nwparker/code/orca-internal',
  displayName: 'orca-internal',
  badgeColor: '#737373',
  repoIcon: { type: 'letters', text: 'OI' },
  addedAt: 6
}

export const uploadRepo: Repo = {
  ...githubRepo,
  id: 'orca-upload',
  repoIcon: {
    type: 'image',
    src: 'https://github.com/github.png?size=64',
    source: 'upload',
    label: 'logo.png'
  }
}

/** No icon chosen, but a picked color, so Reset is available. */
export const noneRepo: Repo = { ...githubRepo, id: 'orca-none', repoIcon: null }

export const pinnedRepo: Repo = {
  ...githubRepo,
  id: 'orca-pinned',
  githubAccountRef: 'gh:github.com:octocat'
}

export const REPOS = [
  githubRepo,
  forkRepo,
  gitlabRepo,
  folderRepo,
  longRepo,
  lettersRepo,
  noneRepo,
  uploadRepo,
  pinnedRepo
]
