import { useRef } from 'react'
import { formatDuration } from '../../lib/heatmap'
import type { FocusSession } from '../../lib/sessions'
import type { Tag } from '../../lib/tags'

const dateFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' })

interface Props {
  date: Date
  sessions: FocusSession[]
  tags: Tag[]
  onDelete: (id: string) => void
  onClose: () => void
}

/** The sessions on one heatmap day, each with a delete button. */
export function DayLog({ date, sessions, tags, onDelete, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const tagName = (s: FocusSession) => tags.find((t) => t.id === s.tag)?.name ?? 'Untagged'

  const remove = (s: FocusSession) => {
    const what = `${formatDuration(s.focusedMs)} ${tagName(s)} session from ${timeFormat.format(s.start)}`
    if (!window.confirm(`Delete the ${what}? This can't be undone.`)) return
    onDelete(s.id)
    // The deleted row's button is gone; keep keyboard focus inside the panel.
    closeRef.current?.focus()
  }

  return (
    <section className="daylog" aria-labelledby="daylog-heading">
      <header className="daylog-header">
        <h3 id="daylog-heading">{dateFormat.format(date)}</h3>
        <button type="button" className="link-btn" ref={closeRef} onClick={onClose}>
          Close
        </button>
      </header>
      {sessions.length === 0 ? (
        <p className="daylog-empty">No sessions on this day.</p>
      ) : (
        <ul className="daylog-list">
          {sessions.map((s) => (
            <li key={s.id} className="daylog-row">
              <span className="daylog-time">
                {timeFormat.format(s.start)} – {timeFormat.format(s.end)}
              </span>
              <span className="daylog-tag">{tagName(s)}</span>
              <span className="daylog-duration">{formatDuration(s.focusedMs)}</span>
              <button
                type="button"
                className="link-btn daylog-delete"
                aria-label={`Delete ${tagName(s)} session from ${timeFormat.format(s.start)}`}
                onClick={() => remove(s)}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
