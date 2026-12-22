import { readSourceControlLaunchRecipeAgentId } from '../../../../../../shared/source-control/ai/source-control-launch-agent-selection'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../../shared/execution-host/execution-host'
import { SourceControlMoveChangesDialog } from '../commit/move-changes-dialog'
import { SourceControlStashEntryDialog } from '../commit/stash-entry-dialog'
import { SourceControlStashPushDialog } from '../commit/stash-push-dialog'
import { SourceControlDialogLayer } from './dialog-layer'
import type { SourceControlPanelReadyProps } from './panel-props'

/** Every modal the panel can raise, kept outside the scrolling surface so none of them clip. */
export function SourceControlPanelDialogs({
  activeRepo,
  activeWorktree,
  model
}: SourceControlPanelReadyProps) {
  const {
    activeConnectionId,
    activeGroupId,
    applyStash,
    branchName,
    cancelPendingStashPush,
    dropStash,
    executeMoveChanges,
    executeStashPush,
    isExecutingBulk,
    isMutatingStash,
    pendingStashPush,
    selectedStash,
    setSelectedStash,
    moveChangesDialogOpen,
    setMoveChangesDialogOpen,
    activeSourceControlLaunchPlatform,
    activeWorktreeId,
    baseRefDialogOpen,
    baseRefOwnedByWorktree,
    cancelPendingDiscard,
    commitGenerationDialogOpen,
    confirmPendingDiscard,
    getLaunchActionRecipe,
    handleConfirmDiffCommentsClear,
    handleGenerate,
    handleGeneratePullRequestFields,
    handleSaveCommitMessageGenerationDefaults,
    handleSavePullRequestGenerationDefaults,
    isClearingDiffComments,
    openSourceControlAiSettings,
    pendingDiffCommentsClearCount,
    pendingDiffCommentsClearDescription,
    pendingDiscard,
    pickerBaseRef,
    pullRequestGenerationDialogOpen,
    refreshBranchCompare,
    resolveConflictsEditor,
    resolveConflictsComposerOpen,
    resolveConflictsPrompt,
    resolveConflictsRecoveryContext,
    resolvedPendingDiffCommentsClear,
    saveLaunchActionDefault,
    setBaseRefDialogOpen,
    setCommitGenerationDialogOpen,
    setPendingDiffCommentsClear,
    setPullRequestGenerationDialogOpen,
    setResolveConflictsComposerOpen,
    settings,
    sourceControlAiActionsVisible,
    sourceControlAiDiscoveryHostKey,
    updateRepo,
    updateWorktreeMeta
  } = model

  return (
    <>
      <SourceControlMoveChangesDialog
        open={moveChangesDialogOpen}
        onOpenChange={setMoveChangesDialogOpen}
        repoId={activeRepo.id}
        currentWorktreeId={activeWorktreeId}
        hostId={activeWorktree.hostId ?? LOCAL_EXECUTION_HOST_ID}
        sourceBranchName={branchName}
        onSelectTarget={(target) => void executeMoveChanges(target)}
      />
      <SourceControlStashPushDialog
        pending={pendingStashPush}
        branchName={branchName}
        isExecuting={isExecutingBulk}
        onCancel={cancelPendingStashPush}
        onSubmit={(submission) => void executeStashPush(submission)}
      />
      <SourceControlStashEntryDialog
        stash={selectedStash}
        isMutating={isMutatingStash}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedStash(null)
          }
        }}
        onApply={(stash) => void applyStash(stash)}
        onDelete={(stash) => void dropStash(stash)}
      />
      <SourceControlDialogLayer
        clearNotesOpen={resolvedPendingDiffCommentsClear !== null}
        clearNotesDescription={pendingDiffCommentsClearDescription}
        clearNotesCount={pendingDiffCommentsClearCount}
        isClearingNotes={isClearingDiffComments}
        onDismissClearNotes={() => setPendingDiffCommentsClear(null)}
        onConfirmClearNotes={() => void handleConfirmDiffCommentsClear()}
        pendingDiscard={pendingDiscard}
        onCancelDiscard={cancelPendingDiscard}
        onConfirmDiscard={confirmPendingDiscard}
        baseRefDialogOpen={baseRefDialogOpen}
        onBaseRefDialogOpenChange={setBaseRefDialogOpen}
        baseRefRepoId={activeRepo.id}
        baseRefHostId={model.scope?.executionHostId ?? undefined}
        pickerBaseRef={pickerBaseRef}
        onSelectBaseRef={(ref) => {
          if (baseRefOwnedByWorktree && activeWorktreeId) {
            void updateWorktreeMeta(activeWorktreeId, { baseRef: ref })
          } else {
            void updateRepo(activeRepo.id, { worktreeBaseRef: ref })
          }
          setBaseRefDialogOpen(false)
          window.setTimeout(() => void refreshBranchCompare(), 0)
        }}
        onUsePrimaryBaseRef={() => {
          if (baseRefOwnedByWorktree && activeWorktreeId) {
            void updateWorktreeMeta(activeWorktreeId, { baseRef: undefined })
          } else {
            void updateRepo(activeRepo.id, { worktreeBaseRef: undefined })
          }
          setBaseRefDialogOpen(false)
          window.setTimeout(() => void refreshBranchCompare(), 0)
        }}
        sourceControlAiActionsVisible={sourceControlAiActionsVisible}
        resolveConflictsEditor={resolveConflictsEditor}
        resolveConflictsComposerOpen={resolveConflictsComposerOpen}
        recoveryContext={resolveConflictsRecoveryContext}
        onResolveConflictsComposerOpenChange={setResolveConflictsComposerOpen}
        resolveConflictsPrompt={resolveConflictsPrompt}
        worktreeId={activeWorktreeId}
        groupId={activeGroupId ?? activeWorktreeId}
        connectionId={activeConnectionId}
        repoId={activeRepo.id}
        launchPlatform={activeSourceControlLaunchPlatform}
        savedResolveConflictsAgentId={readSourceControlLaunchRecipeAgentId(
          getLaunchActionRecipe('resolveConflicts')
        )}
        savedResolveConflictsCommandInputTemplate={
          getLaunchActionRecipe('resolveConflicts').commandInputTemplate ?? null
        }
        savedResolveConflictsAgentArgs={getLaunchActionRecipe('resolveConflicts').agentArgs ?? null}
        onSaveAgentDefault={saveLaunchActionDefault}
        onOpenSourceControlAiSettings={openSourceControlAiSettings}
        commitGenerationDialogOpen={commitGenerationDialogOpen}
        onCommitGenerationDialogOpenChange={setCommitGenerationDialogOpen}
        pullRequestGenerationDialogOpen={pullRequestGenerationDialogOpen}
        onPullRequestGenerationDialogOpenChange={setPullRequestGenerationDialogOpen}
        settings={settings}
        repo={activeRepo}
        discoveryHostKey={sourceControlAiDiscoveryHostKey}
        linkedIssue={activeWorktree.linkedIssue ?? null}
        onGenerateCommitMessage={(params) => {
          void handleGenerate({ sourceControlAiResolvedParams: params })
        }}
        onSaveCommitMessageDefaults={handleSaveCommitMessageGenerationDefaults}
        onGeneratePullRequestFields={(params) => {
          void handleGeneratePullRequestFields({ sourceControlAiResolvedParams: params })
        }}
        onSavePullRequestDefaults={handleSavePullRequestGenerationDefaults}
      />
    </>
  )
}
