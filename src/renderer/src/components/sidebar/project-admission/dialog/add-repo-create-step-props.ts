import type { useCreateRepo } from '../create/useCreateRepo'

/** The create step's fields and handlers; every edit clears the last create error. */
export function addRepoCreateStepProps(
  createRepo: ReturnType<typeof useCreateRepo>,
  createKind: 'git' | 'folder',
  markCreateParentTouched: (parent: string) => void
) {
  return {
    createName: createRepo.createName,
    createParent: createRepo.createParent,
    createKind,
    createError: createRepo.createError,
    isCreating: createRepo.isCreating,
    githubAccounts: createRepo.githubAccounts,
    githubAccountsLoading: createRepo.githubAccountsLoading,
    githubAccountRef: createRepo.githubAccountRef,
    onCreateNameChange: (value: string): void => {
      createRepo.setCreateName(value)
      createRepo.setCreateError(null)
    },
    onCreateParentChange: (value: string): void => {
      markCreateParentTouched(value)
      createRepo.setCreateParent(value)
      createRepo.setCreateError(null)
    },
    onGithubAccountChange: (value: string): void => {
      createRepo.setGithubAccountRef(value)
      createRepo.setCreateError(null)
    },
    onCreateKindChange: createRepo.setCreateKind,
    onPickCreateParent: (): void => {
      void createRepo.handlePickParent().then((dir) => {
        if (dir) {
          markCreateParentTouched(dir)
        }
      })
    },
    onCreate: (): void => void createRepo.handleCreate(createKind)
  }
}
