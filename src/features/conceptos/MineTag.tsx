import { useLocale } from '../../i18n'
import type { ConceptSource } from './conceptosApi'

/** Marks a Company concept ("Mine" / "Propio"); a Catalog concept shows nothing. */
export function MineTag({ source }: { source: ConceptSource }) {
  const { messages: m } = useLocale()
  if (source !== 'COMPANY') return null
  return (
    <span className="badge concept-mine" data-tone="accent">
      {m.conceptos.import.mine}
    </span>
  )
}
