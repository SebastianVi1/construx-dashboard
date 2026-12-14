import { Component, type ReactNode } from 'react'
import { useLocale } from '../../i18n'
import { Notice } from '../page'

type Props = { children: ReactNode }

type State = { failed: boolean }

/**
 * Keeps a render error inside one section: the section shows a message with "Try again" instead of the whole page
 * going blank. Give it a `key` (for example the active tab) so moving elsewhere starts it fresh. React already
 * reports the caught error in the console during development.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <SectionError onRetry={() => this.setState({ failed: false })} />
  }
}

function SectionError({ onRetry }: { onRetry: () => void }) {
  const { messages: m } = useLocale()
  return (
    <Notice tone="error" action={{ label: m.common.tryAgain, onClick: onRetry }}>
      {m.common.sectionError}
    </Notice>
  )
}
