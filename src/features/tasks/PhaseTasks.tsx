import { TaskBoardSkeleton } from './TaskSkeletons'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useRemoteData } from '../../components/data/useRemoteData'
import { ConfirmDialog } from '../../components/modal'
import { Notice } from '../../components/page'
import { formatMessage, useLocale } from '../../i18n'
import { BudgetAmountDialog } from '../finance/BudgetAmountDialog'
import type { Goal } from '../goals/goalsApi'
import { usePermissions } from '../permissions'
import { budgetErrorText, taskConceptActions, taskConceptErrorKind, taskConceptErrorText } from './taskConceptRules'
import { editTaskPath, newTaskPath, savedTaskText, type SavedTask } from './taskFormRoute'
import { canBuildFromConcepts, conceptSelectionPath } from '../conceptSelection/conceptSelectionRules'
import { AwaitingPriceBadge, TaskDue, TaskMoveButtons, TaskStatusBadge, TaskTeamSummary } from './TaskBits'
import { groupByStatus, taskActions, taskDetailPath, type TaskActions } from './taskRules'
import {
  buildTaskTree,
  leafProgress,
  levelOf,
  moveTargets,
  stepPosition,
  visibleNodes,
} from './taskTree'
import {
  deleteTask,
  listTasks,
  moveTask,
  setTaskBudget,
  taskErrorKind,
  type PhaseRef,
  type Task,
  type TaskFilter,
  type TaskStatus,
} from './tasksApi'
import { useTaskMove } from './useTaskMove'
import './tasks.css'
import { useCurrency } from '../../currency'

type PhaseTasksProps = {
  organizationId: string
  siteId: string
  goal: Goal
  filter: TaskFilter
  onSite: boolean | undefined
  /** A task was added, changed or removed: phase and site progress are stale. */
  onChanged: () => void
  /** The view that opens first. A phase's own page opens on the tree. */
  defaultView?: 'board' | 'tree'
  /** The task the task page just saved, read by this screen (`useSavedTask`); announced once. */
  savedTask?: SavedTask | null
}

type Dialog =
  | { kind: 'budget'; task: Task }
  | { kind: 'delete'; task: Task }
  | null

/** The two ways to see a phase's tasks: columns by status (drag to start or finish), or the tree (ADR 0012). */
type View = 'board' | 'tree'

/** Tasks nest without limit, but the indent stops here so deep rows stay on screen. */
const MAX_INDENT_LEVELS = 6

/** The move target that puts a task directly under its phase. Task ids are UUIDs, so this cannot collide. */
const PHASE_LEVEL = '__phase__'

/**
 * Tasks of one phase. The default view is the board: columns by status, where a task with no children can be dragged
 * into "In progress" (start) or "Done" (complete). The tree view shows each task inside the one above it (ADR 0012); a
 * task with child tasks takes its dates, budget and status from them, so it cannot be dragged. Filters come from the
 * server with the tasks above each match. Budgets need VIEW_BUDGET / MANAGE_BUDGET.
 */
export function PhaseTasks({ organizationId, siteId, goal, filter, onSite, onChanged, defaultView = 'board', savedTask = null }: PhaseTasksProps) {
  const { messages: m } = useLocale()
  const { money } = useCurrency()
  const t = m.tasks
  const navigate = useNavigate()
  const location = useLocation()
  // Adding or editing is a page of its own; it comes back here, to this URL.
  const here = location.pathname + location.search
  const { access, can } = usePermissions()
  const at: PhaseRef = { organizationId, siteId, goalId: goal.id }
  const tasks = useRemoteData(
    `${organizationId}:${siteId}:${goal.id}:tasks:${filter.status ?? ''}:${filter.assigneeAccessId ?? ''}`,
    () => listTasks(at, filter),
  )
  const [view, setView] = useState<View>(defaultView)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [notice, setNotice] = useState<string | null>(() =>
    savedTask ? savedTaskText(savedTask, m) : null,
  )
  const [treeError, setTreeError] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set())
  const [drag, setDrag] = useState<{ task: Task; actions: TaskActions } | null>(null)
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null)
  const [now] = useState(() => new Date())

  const canCreate = can('MANAGE_ACTIVITY', siteId, { onSite })
  const myMembershipId = access?.membershipId ?? null
  const canViewBudget = can('VIEW_BUDGET')
  const canManageBudget = can('MANAGE_BUDGET')
  const canViewPrices = can('VIEW_PRICES')
  const canBuild = canBuildFromConcepts(access, siteId, onSite)

  /** A change to one task can move its parents' dates, budget and status, so the whole tree is read again. */
  function refresh() {
    tasks.reload()
    onChanged()
  }

  function replace(task: Task) {
    tasks.update((list) => list.map((item) => (item.id === task.id ? task : item)))
    refresh()
  }

  const moves = useTaskMove(replace)

  function dragMoveKind(task: Task, targetStatus: TaskStatus, actions: TaskActions): 'start' | 'complete' | null {
    if (task.status === targetStatus) return null
    if (targetStatus === 'IN_PROGRESS' && task.status === 'TODO' && actions.start) return 'start'
    if (targetStatus === 'DONE' && task.status !== 'DONE' && actions.complete) return 'complete'
    return null
  }

  async function saveBudget(task: Task, amount: number | null) {
    const updated = await setTaskBudget(at, task.id, amount)
    setDialog(null)
    setNotice(formatMessage(t.budget.saved, { name: updated.name }))
    refresh()
  }

  function budgetError(error: unknown): string {
    return budgetErrorText(error, m)
  }

  async function remove(task: Task) {
    try {
      await deleteTask(at, task.id)
      moves.clear()
      setDialog(null)
      setNotice(formatMessage(t.deleted, { name: task.name }))
      refresh()
    } catch (error) {
      const kind = taskErrorKind(error)
      setDeleteError(kind === 'transition' ? t.remove.hasExpenses : t.error[kind])
    }
  }

  /** Moves a task under another task of the phase (or to the top level), at a position among its siblings. */
  async function moveTo(task: Task, parentId: string | null, position: number | null = null) {
    setNotice(null)
    setTreeError(null)
    try {
      await moveTask(at, task.id, { parentId, position })
      setNotice(formatMessage(t.moved, { name: task.name }))
      refresh()
    } catch (error) {
      setTreeError(
        taskConceptErrorKind(error) === 'taskHasConcept'
          ? taskConceptErrorText(error, m, money)
          : t.error[taskErrorKind(error)],
      )
    }
  }

  function toggle(id: string) {
    setCollapsed((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const feedback =
    moves.outcome?.kind === 'error' ? (
      <Notice tone="error">{t.error[moves.outcome.error]}</Notice>
    ) : moves.outcome ? (
      <Notice tone="success">
        {formatMessage(moves.outcome.kind === 'start' ? t.started : t.completed, { name: moves.outcome.task.name })}
      </Notice>
    ) : notice ? (
      <Notice tone="success">{notice}</Notice>
    ) : null

  const list = tasks.data ?? []
  const filtered = Boolean(filter.status || filter.assigneeAccessId)
  const allNodes = visibleNodes(buildTaskTree(list), new Set())
  const depthById = new Map(allNodes.map((node) => [node.task.id, node.depth]))
  const nodeById = new Map(allNodes.map((node) => [node.task.id, node]))
  const childCountById = new Map(allNodes.map((node) => [node.task.id, node.children.length]))

  /** The actions a task offers, the same in both views. */
  function actionsFor(task: Task, allowed: TaskActions) {
    const childCount = childCountById.get(task.id) ?? 0
    const up = stepPosition(list, task, -1)
    const down = stepPosition(list, task, 1)
    // A task with a concept cannot take tasks inside it (TASK_HAS_CONCEPT), so it is no move target either.
    const targets = allowed.move
      ? moveTargets(list, task).filter((target) => target.id !== task.parentId && !target.hasConcept)
      : []
    const addInside = allowed.addInside && !task.hasConcept
    // Finance writes a concept without MANAGE_ACTIVITY; the task page then lets it change only the budget.
    const conceptEdit = taskConceptActions(access, task).edit
    if (
      !(allowed.start || allowed.complete || allowed.edit || allowed.reassign || allowed.remove || addInside || allowed.move || canManageBudget || conceptEdit)
    ) {
      return null
    }
    return (
      <div className="task-item__actions">
        {allowed.start || allowed.complete ? (
          <TaskMoveButtons
            task={task}
            actions={allowed}
            busy={moves.busyId === task.id}
            disabled={moves.busyId !== null}
            onMove={(kind) => {
              setNotice(null)
              setTreeError(null)
              void moves.move(at, task, kind)
            }}
          />
        ) : null}
        {allowed.move && up !== null ? (
          <button
            type="button"
            className="task-link"
            aria-label={formatMessage(t.moveUpLabel, { name: task.name })}
            onClick={() => void moveTo(task, task.parentId, up)}
          >
            {t.moveUp}
          </button>
        ) : null}
        {allowed.move && down !== null ? (
          <button
            type="button"
            className="task-link"
            aria-label={formatMessage(t.moveDownLabel, { name: task.name })}
            onClick={() => void moveTo(task, task.parentId, down)}
          >
            {t.moveDown}
          </button>
        ) : null}
        {allowed.move && (targets.length > 0 || task.parentId !== null) ? (
          <select
            className="task-tree__move"
            aria-label={formatMessage(t.moveToLabel, { name: task.name })}
            value=""
            disabled={moves.busyId !== null}
            onChange={(event) => {
              const value = event.target.value
              if (value === '') return
              void moveTo(task, value === PHASE_LEVEL ? null : value)
            }}
          >
            <option value="">{t.moveTo}</option>
            {task.parentId !== null ? <option value={PHASE_LEVEL}>{t.moveToPhase}</option> : null}
            {targets.map((target) => (
              <option key={target.id} value={target.id}>
                {target.name}
              </option>
            ))}
          </select>
        ) : null}
        {addInside ? (
          <button
            type="button"
            className="task-link"
            aria-label={formatMessage(t.addInsideLabel, { name: task.name })}
            onClick={() => navigate(newTaskPath(siteId, goal.id, { parentId: task.id, returnTo: here }))}
          >
            {t.addInside}
          </button>
        ) : null}
        {allowed.edit || allowed.reassign || conceptEdit ? (
          <button
            type="button"
            className="task-link"
            aria-label={formatMessage(t.editLabel, { name: task.name })}
            onClick={() => navigate(editTaskPath(task, here))}
          >
            {t.edit}
          </button>
        ) : null}
        {canManageBudget && childCount === 0 && task.hasConcept ? (
          <span className="task-item__hint">{t.concept.budgetFromConcept}</span>
        ) : canManageBudget && childCount === 0 ? (
          <button
            type="button"
            className="task-link"
            aria-label={formatMessage(t.budget.actionLabel, { name: task.name })}
            onClick={() => {
              setNotice(null)
              setTreeError(null)
              setDialog({ kind: 'budget', task })
            }}
          >
            {t.budget.action}
          </button>
        ) : null}
        {allowed.remove ? (
          <button
            type="button"
            className="task-link task-link--danger"
            aria-label={formatMessage(t.deleteLabel, { name: task.name })}
            onClick={() => {
              setDeleteError(null)
              setDialog({ kind: 'delete', task })
            }}
          >
            {t.delete}
          </button>
        ) : null}
      </div>
    )
  }

  /**
   * With VIEW_PRICES, a task with a concept shows its code or "Hand-made"; the summary is null otherwise. "Awaiting
   * price" shows for every caller: it reveals no figure.
   */
  function conceptTag(task: Task) {
    const code =
      canViewPrices && task.concept !== null ? (
        <span className="badge task-concept__tag" data-tone="accent" title={task.concept.description}>
          {task.concept.catalogConceptCode ?? t.concept.handMade}
        </span>
      ) : null
    return (
      <>
        {code}
        {task.conceptAwaitingPrice ? <AwaitingPriceBadge label={m.selection.awaitingPriceTag} /> : null}
      </>
    )
  }

  const groups = groupByStatus(list).filter((group) => !filter.status || group.status === filter.status)
  const rows = visibleNodes(buildTaskTree(list), collapsed)

  return (
    <div className="phase-tasks">
      <div className="phase-tasks__toolbar" data-tour={canCreate ? 'task-create' : undefined}>
        {canCreate ? (
          <button
            type="button"
            className="button button--small"
            aria-label={formatMessage(t.addLabel, { phase: goal.name })}
            onClick={() => navigate(newTaskPath(siteId, goal.id, { returnTo: here }))}
          >
            {t.add}
          </button>
        ) : null}
        {canBuild ? (
          <button
            type="button"
            className="button button--small"
            aria-label={formatMessage(m.selection.buttonLabel, { phase: goal.name })}
            onClick={() => navigate(conceptSelectionPath(siteId, goal.id, here))}
          >
            {m.selection.button}
          </button>
        ) : null}
        <div className="filter-tabs" role="group" aria-label={t.view.label}>
          <button
            type="button"
            className="filter-tabs__tab"
            aria-pressed={view === 'board'}
            onClick={() => setView('board')}
          >
            {t.view.board}
          </button>
          <button
            type="button"
            className="filter-tabs__tab"
            aria-pressed={view === 'tree'}
            onClick={() => setView('tree')}
          >
            {t.view.tree}
          </button>
        </div>
      </div>

      {feedback}
      {treeError ? <Notice tone="error">{treeError}</Notice> : null}

      {tasks.data ? (
        list.length === 0 ? (
          <p className="phase-tasks__empty">{filtered ? t.noResults : t.empty}</p>
        ) : view === 'board' ? (
          <div
            className="task-board"
            data-columns={groups.length}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOverColumn(null)
            }}
          >
            {groups.map((group) => {
              const moveKind = drag ? dragMoveKind(drag.task, group.status, drag.actions) : null
              const isOver = drag !== null && dragOverColumn === group.status
              return (
                <section
                  key={group.status}
                  className="task-column"
                  aria-label={t.status[group.status]}
                  data-drop-valid={isOver && moveKind !== null ? '' : undefined}
                  data-drop-invalid={isOver && moveKind === null ? '' : undefined}
                  onDragEnter={() => { if (drag && !moves.busyId) setDragOverColumn(group.status) }}
                  onDragOver={(e) => { if (drag && moveKind !== null) e.preventDefault() }}
                  onDrop={() => {
                    if (!drag || !moveKind) return
                    const { task } = drag
                    setDrag(null)
                    setDragOverColumn(null)
                    setNotice(null)
                    void moves.move(at, task, moveKind)
                  }}
                >
                  <h4 className="task-column__title" data-status={group.status}>
                    {t.status[group.status]}
                    <span className="data-mono task-column__count">{group.tasks.length}</span>
                  </h4>
                  {group.tasks.length === 0 ? (
                    <p className="task-column__empty">{t.emptyGroup}</p>
                  ) : (
                    <ul className="task-list">
                      {group.tasks.map((task) => {
                        const allowed = taskActions(access, task, { onSite })
                        const canDrag = !moves.busyId && (allowed.start || allowed.complete)
                        const depth = depthById.get(task.id) ?? 0
                        const node = nodeById.get(task.id)
                        const progress = node && node.children.length > 0 ? leafProgress(node) : null
                        return (
                          <li
                            key={task.id}
                            className="task-item"
                            data-status={task.status}
                            data-level={levelOf(depth)}
                            draggable={canDrag}
                            data-dragging={drag?.task.id === task.id ? '' : undefined}
                            onDragStart={() => {
                              setDrag({ task, actions: allowed })
                              setNotice(null)
                            }}
                            onDragEnd={() => {
                              setDrag(null)
                              setDragOverColumn(null)
                            }}
                          >
                            <p className="task-item__name">
                              <span className="task-tree__level">{t.levels[levelOf(depth)]}</span>{' '}
                              <Link
                                className="table-link"
                                to={taskDetailPath(task)}
                                aria-label={formatMessage(t.openLabel, { name: task.name })}
                              >
                                {task.name}
                              </Link>
                            </p>
                            <p className="task-item__meta">
                              {conceptTag(task)}
                              {task.assignees.length > 0 ? <TaskTeamSummary task={task} myMembershipId={myMembershipId} /> : null}
                              <TaskDue task={task} now={now} />
                              {progress ? (
                                <span className="data-mono">
                                  {formatMessage(t.leafProgress, { done: progress.done, total: progress.total })}
                                </span>
                              ) : null}
                            </p>
                            {canViewBudget && task.allocatedBudget !== null ? (
                              <p className="task-item__meta data-mono">
                                {task.spent === null
                                  ? formatMessage(t.budget.value, { amount: money(task.allocatedBudget) })
                                  : formatMessage(t.budget.valueSpent, { amount: money(task.allocatedBudget), spent: money(task.spent) })}
                              </p>
                            ) : null}
                            {actionsFor(task, allowed)}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </section>
              )
            })}
          </div>
        ) : (
          <ul className="task-tree" aria-label={t.treeLabel}>
            {rows.map((node) => {
              const { task, depth, children } = node
              const level = levelOf(depth)
              const allowed = taskActions(access, task, { onSite })
              const isCollapsed = collapsed.has(task.id)
              const progress = children.length > 0 ? leafProgress(node) : null
              return (
                <li
                  key={task.id}
                  className="task-tree__row"
                  data-level={level}
                  data-status={task.status}
                  style={{ paddingInlineStart: `${Math.min(depth, MAX_INDENT_LEVELS) * 1.5}rem` }}
                >
                  <div className="task-tree__head">
                    {children.length > 0 ? (
                      <button
                        type="button"
                        className="task-tree__toggle"
                        aria-expanded={!isCollapsed}
                        aria-label={formatMessage(isCollapsed ? t.expandLabel : t.collapseLabel, { name: task.name })}
                        onClick={() => toggle(task.id)}
                      >
                        {isCollapsed ? '▸' : '▾'}
                      </button>
                    ) : (
                      <span className="task-tree__toggle-spacer" aria-hidden="true" />
                    )}
                    <span className="task-tree__level">{t.levels[level]}</span>
                    <Link
                      className="table-link"
                      to={taskDetailPath(task)}
                      aria-label={formatMessage(t.openLabel, { name: task.name })}
                    >
                      {task.name}
                    </Link>
                    <TaskStatusBadge status={task.status} labels={t.status} />
                  </div>
                  <p className="task-item__meta">
                    {conceptTag(task)}
                    {task.assignees.length > 0 ? <TaskTeamSummary task={task} myMembershipId={myMembershipId} /> : null}
                    <TaskDue task={task} now={now} />
                    {progress ? (
                      <span className="data-mono">
                        {formatMessage(t.leafProgress, { done: progress.done, total: progress.total })}
                      </span>
                    ) : null}
                  </p>
                  {canViewBudget && task.allocatedBudget !== null ? (
                    <p className="task-item__meta data-mono">
                      {task.spent === null
                                  ? formatMessage(t.budget.value, { amount: money(task.allocatedBudget) })
                                  : formatMessage(t.budget.valueSpent, { amount: money(task.allocatedBudget), spent: money(task.spent) })}
                    </p>
                  ) : null}
                  {actionsFor(task, allowed)}
                </li>
              )
            })}
          </ul>
        )
      ) : tasks.status === 'error' ? (
        <Notice tone="error" action={{ label: t.retry, onClick: tasks.reload }}>
          {t.loadError}
        </Notice>
      ) : (
        <TaskBoardSkeleton columns={view === 'board' && !filter.status ? 3 : 1} />
      )}

      {dialog?.kind === 'budget' ? (
        <BudgetAmountDialog
          title={t.budget.dialogTitle}
          description={t.budget.dialogBody}
          current={dialog.task.allocatedBudget}
          save={(amount) => saveBudget(dialog.task, amount)}
          errorMessage={budgetError}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === 'delete' ? (
        <ConfirmDialog
          title={t.remove.title}
          body={t.remove.body}
          confirmLabel={t.remove.confirm}
          pendingLabel={t.remove.pending}
          cancelLabel={t.cancel}
          error={deleteError}
          onConfirm={() => remove(dialog.task)}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </div>
  )
}
