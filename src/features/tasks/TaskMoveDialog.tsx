import { useState } from 'react'
import { Field } from '../../components/form'
import { ConfirmDialog } from '../../components/modal'
import { formatMessage, useLocale } from '../../i18n'
import { progressNoteMaxLength } from './progressNotesApi'
import type { TaskMoves } from './useTaskMove'

/**
 * The confirmation a task move waits for: a plain yes/no to finish a task, and a required reason to reopen one
 * (saved on the task as a progress note). Render it next to `useTaskMove`; it shows nothing until a move is pending.
 */
export function TaskMoveDialog({ moves }: { moves: TaskMoves }) {
  const { pending } = moves
  if (!pending) return null
  return pending.kind === 'complete' ? <CompleteDialog moves={moves} name={pending.task.name} /> : <ReopenDialog moves={moves} name={pending.task.name} />
}

function CompleteDialog({ moves, name }: { moves: TaskMoves; name: string }) {
  const { messages: m } = useLocale()
  const t = m.tasks
  return (
    <ConfirmDialog
      title={t.completeDialog.title}
      body={formatMessage(t.completeDialog.body, { name })}
      confirmLabel={t.completeDialog.confirm}
      pendingLabel={t.working}
      cancelLabel={t.cancel}
      confirmTone="primary"
      error={moves.pendingError ? t.error[moves.pendingError] : null}
      onConfirm={() => moves.confirm()}
      onClose={moves.cancel}
    />
  )
}

function ReopenDialog({ moves, name }: { moves: TaskMoves; name: string }) {
  const { messages: m } = useLocale()
  const t = m.tasks
  const [reason, setReason] = useState('')
  return (
    <ConfirmDialog
      title={t.reopenDialog.title}
      body={formatMessage(t.reopenDialog.body, { name })}
      confirmLabel={t.reopenDialog.confirm}
      pendingLabel={t.working}
      cancelLabel={t.cancel}
      confirmTone="primary"
      confirmDisabled={reason.trim() === ''}
      error={moves.pendingError ? t.error[moves.pendingError] : null}
      onConfirm={() => moves.confirm(reason)}
      onClose={moves.cancel}
    >
      <Field
        config={{
          name: 'task-reopen-reason',
          label: t.reopenDialog.reasonLabel,
          type: 'textarea',
          rows: 3,
          maxLength: progressNoteMaxLength,
          placeholder: t.reopenDialog.reasonPlaceholder,
          hint: t.reopenDialog.reasonHint,
        }}
        value={reason}
        onChange={setReason}
      />
    </ConfirmDialog>
  )
}
