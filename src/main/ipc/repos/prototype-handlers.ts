import type { BrowserWindow } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import type { Store } from '../../persistence/loading-store/store'
import type { RepositoryMetadataOwner } from '../../workspaces/catalog/imported-folder-project-link'
import type {
  PromotePrototypeArgs,
  PrototypePromotionTarget
} from '../../../shared/prototype-types'
import { createPrototype } from '../../prototypes/prototype-provisioning'
import { preflightPrototypePromotion, promotePrototype } from '../../prototypes/prototype-promotion'
import { deletePrototypeFiles } from '../../prototypes/prototype-removal'
import { invalidateAuthorizedRootsCache } from '../worktrees/removal/registered-worktree-roots-cache'
import { notifyReposChanged } from './repos-changed-notification'

export function registerPrototypeHandlers(
  mainWindow: BrowserWindow | null,
  store: Store,
  enqueueMetadata: RepositoryMetadataOwner['enqueueRepositoryMetadata'],
  ipc: IpcHandleRegistrar
): void {
  const afterCatalogChange = (): void => {
    invalidateAuthorizedRootsCache()
    notifyReposChanged(mainWindow)
  }

  ipc.handle('prototypes:create', async () => {
    const result = await createPrototype(store)
    if ('repo' in result) {
      afterCatalogChange()
    }
    return result
  })

  ipc.handle(
    'prototypes:preflightPromote',
    (_event, args: PrototypePromotionTarget & { repoId: string }) =>
      preflightPrototypePromotion(store, args)
  )

  ipc.handle('prototypes:promote', async (_event, args: PromotePrototypeArgs) => {
    const result = await promotePrototype(store, args)
    afterCatalogChange()
    if ('repo' in result) {
      enqueueMetadata([result.repo])
    }
    return result
  })

  ipc.handle('prototypes:deleteFiles', (_event, args: { path: string }) =>
    deletePrototypeFiles(store, args.path)
  )
}
