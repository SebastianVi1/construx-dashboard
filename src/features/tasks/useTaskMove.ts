import { useState } from 'react'
import type { Messages } from '../../i18n'
import { completeTask, reopenTask, startTask, taskErrorKind, type PhaseRef, type Task, type TaskErrorKind } from './tasksApi'

export type MoveKind = 'start' | 'complete' | 'reopen'

export type MoveOutcome = { kind: MoveKind; task: Task } | { kind: 'error'; error: TaskErrorKind }

/** A move waiting for the person to confirm it: finishing a task, or reopening it (which needs a reason). */
export type PendingMove = { at: PhaseRef; task: Task; kind: 'complete' | 'reopen' }

/**
 * Start, finish or reopen one task at a time, with the busy task and the last outcome. Starting goes straight
 * through; finishing and reopening wait in `pending` until `confirm` (the dialog in `TaskMoveDialog`), so a stray
 * click or drop cannot change a task's status. A failed confirm keeps the dialog open with `pendingError`.
 */
export function useTaskMove(onMoved: (task: Task, kind: MoveKind) => void) {
  const [busyId, setBusyId] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<MoveOutcome | null>(null)
  const [pending, setPending] = useState<PendingMove | null>(null)
  const [pendingError, setPendingError] = useState<TaskErrorKind | null>(null)

  async function run(at: PhaseRef, task: Task, kind: MoveKind, reason: string): Promise<TaskErrorKind | null> {
    setBusyId(task.id)
    setOutcome(null)
    try {
      const moved =
        kind === 'start' ? await startTask(at, task.id)
        : kind === 'complete' ? await completeTask(at, task.id)
        : await reopenTask(at, task.id, reason)
      onMoved(moved, kind)
      setOutcome({ kind, task: moved })
      return null
    } catch (error) {
      return taskErrorKind(error)
    } finally {
      setBusyId(null)
    }
  }

  async function move(at: PhaseRef, task: Task, kind: MoveKind) {
    if (busyId || pending) return
    if (kind !== 'start') {
      setOutcome(null)
      setPendingError(null)
      setPending({ at, task, kind })
      return
    }
    const error = await run(at, task, kind, '')
    if (error) setOutcome({ kind: 'error', error })
  }

  /** Runs the waiting move; `reason` is what a reopen needs. Closes the dialog on success, keeps it on failure. */
  async function confirm(reason = '') {
    if (!pending || busyId) return
    const error = await run(pending.at, pending.task, pending.kind, reason)
    if (error) {
      setPendingError(error)
      return
    }
    setPending(null)
  }

  function cancel() {
    setPending(null)
    setPendingError(null)
  }

  return { busyId, outcome, move, clear: () => setOutcome(null), pending, pendingError, confirm, cancel }
}

export type TaskMoves = ReturnType<typeof useTaskMove>

/** The message that says a move worked: `{name}` is the task. */
export function moveDoneText(t: Messages['tasks'], kind: MoveKind): string {
  return kind === 'start' ? t.started : kind === 'complete' ? t.completed : t.reopened
}
