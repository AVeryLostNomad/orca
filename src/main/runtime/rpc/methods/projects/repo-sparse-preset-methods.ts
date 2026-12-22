import { notShared, defineMethod } from '../../core'
import { RepoSelector } from '../../../../../shared/rpc-contract/github/github-repo-target-params'
import {
  RepoSparsePresetRemove,
  RepoSparsePresetSave
} from '../../../../../shared/rpc-contract/projects/repo-params'

export const REPO_SPARSE_PRESET_METHODS = [
  defineMethod({
    name: 'repo.sparsePresets',
    ...notShared('workspace'),
    params: RepoSelector,
    handler: async (params, { runtime }) => ({
      presets: await runtime.listSparsePresets(params.repo)
    })
  }),
  defineMethod({
    name: 'repo.saveSparsePreset',
    ...notShared('workspace'),
    params: RepoSparsePresetSave,
    handler: async (params, { runtime }) => ({
      preset: await runtime.saveSparsePreset(params.repo, {
        ...(params.id ? { id: params.id } : {}),
        name: params.name,
        directories: params.directories
      })
    })
  }),
  defineMethod({
    name: 'repo.removeSparsePreset',
    ...notShared('workspace'),
    params: RepoSparsePresetRemove,
    handler: async (params, { runtime }) => {
      await runtime.removeSparsePreset(params.repo, params.presetId)
      return { removed: true }
    }
  })
]
