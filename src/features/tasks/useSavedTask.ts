import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { savedTaskOf, type SavedTask } from './taskFormRoute'

/**
 * The task the task page just saved, when it navigated back here (contract §6.2). Read once, then dropped from
 * history, so a reload or a later return does not announce it again. Use it in one component per screen.
 */
export function useSavedTask(): SavedTask | null {
  const location = useLocation()
  const navigate = useNavigate()
  const [saved] = useState(() => savedTaskOf(location.state))

  useEffect(() => {
    if (savedTaskOf(location.state)) navigate(location.pathname + location.search, { replace: true, state: null })
  }, [location.state, location.pathname, location.search, navigate])

  return saved
}
