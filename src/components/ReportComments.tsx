import {
  AlertCircle,
  CheckCircle2,
  Lightbulb,
  MessageCircle,
  Send,
  ThumbsUp,
  Trash2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { AuthSession, ReportComment, ReportCommentKind } from '../types'
import { getInitials } from '../utils/auth'
import {
  COMMENT_KIND_META,
  deleteReportComment,
  fetchReportComments,
  formatRelativeDate,
  markCommentHelpful,
  postReportComment,
} from '../utils/submissions'

interface ReportCommentsProps {
  submissionId: string
  session?: AuthSession | null
  initialCount?: number
  compact?: boolean
  onCountChange?: (nextCount: number) => void
  onNotify?: (msg: string) => void
}

const KIND_OPTIONS: { id: ReportCommentKind; icon: typeof MessageCircle; label: string }[] = [
  { id: 'comment', icon: MessageCircle, label: 'Comment' },
  { id: 'helpful_tip', icon: Lightbulb, label: 'Helpful Tip' },
  { id: 'confirm_issue', icon: AlertCircle, label: 'Still Present' },
  { id: 'fixed_update', icon: CheckCircle2, label: 'Looks Fixed' },
]

export function ReportComments({
  submissionId,
  session = null,
  initialCount = 0,
  compact = false,
  onCountChange,
  onNotify,
}: ReportCommentsProps) {
  const [comments, setComments] = useState<ReportComment[]>([])
  const [loading, setLoading] = useState(true)
  const [kind, setKind] = useState<ReportCommentKind>('helpful_tip')
  const [body, setBody] = useState('')
  const [guestName, setGuestName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [helpfulIds, setHelpfulIds] = useState<string[]>([])
  const onCountChangeRef = useRef(onCountChange)

  useEffect(() => {
    onCountChangeRef.current = onCountChange
  }, [onCountChange])

  const isAdmin = session?.role === 'Administrator'

  useEffect(() => {
    let active = true
    void fetchReportComments(submissionId).then((res) => {
      if (!active) return
      if (res.ok) {
        setComments(res.comments)
        onCountChangeRef.current?.(res.comments.length)
      }
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [submissionId])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (body.trim().length < 3) {
      setError('Please enter at least 3 characters.')
      return
    }
    setSubmitting(true)
    try {
      const res = await postReportComment(submissionId, {
        body: body.trim(),
        kind,
        authorName: session ? undefined : guestName.trim() || undefined,
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      setComments((prev) => [...prev, res.comment])
      onCountChange?.(res.commentCount)
      setBody('')
      setGuestName('')
      onNotify?.('Helpful comment posted!')
    } finally {
      setSubmitting(false)
    }
  }

  const handleHelpful = async (commentId: string) => {
    if (helpfulIds.includes(commentId)) return
    const res = await markCommentHelpful(commentId)
    if (!res.ok) {
      onNotify?.(res.error)
      return
    }
    setHelpfulIds((prev) => [...prev, commentId])
    setComments((prev) =>
      prev.map((c) => (c.id === commentId ? { ...c, helpfulVotes: res.helpfulVotes } : c)),
    )
  }

  const handleDelete = async (commentId: string) => {
    const res = await deleteReportComment(commentId)
    if (!res.ok) {
      onNotify?.(res.error)
      return
    }
    setComments((prev) => prev.filter((c) => c.id !== commentId))
    onCountChange?.(res.commentCount)
    onNotify?.('Comment removed')
  }

  return (
    <div className="pt-3 border-t border-[var(--border)] space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[var(--text-subtle)]">
          <MessageCircle className="w-3.5 h-3.5 text-[var(--accent)]" />
          Community Comments ({loading ? initialCount : comments.length})
        </h4>
      </div>

      {/* Existing Comments */}
      {loading ? (
        <p className="text-xs text-[var(--text-subtle)]">Loading comments...</p>
      ) : comments.length === 0 ? (
        <p className="text-xs text-[var(--text-muted)]">
          No community comments yet — share a detour tip or confirm if this issue is still present.
        </p>
      ) : (
        <div className={`space-y-2 ${compact ? 'max-h-60 overflow-y-auto pr-1' : ''}`}>
          {comments.map((c) => {
            const meta = COMMENT_KIND_META[c.kind] ?? COMMENT_KIND_META.comment
            const voted = helpfulIds.includes(c.id)
            const canDelete = isAdmin || (session && c.userId === session.userId)
            return (
              <div
                key={c.id}
                className="p-3 rounded-2xl bg-[var(--surface-muted)]/80 border border-[var(--border)] space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[10px] font-extrabold flex items-center justify-center shrink-0">
                      {getInitials(c.authorName)}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="text-xs font-extrabold truncate">{c.authorName}</span>
                      <span
                        className="text-[9.5px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-full"
                        style={{ backgroundColor: meta.bg, color: meta.color }}
                      >
                        {meta.label}
                      </span>
                      <span className="text-[10.5px] text-[var(--text-subtle)]">
                        · {formatRelativeDate(c.createdAt)}
                      </span>
                    </div>
                  </div>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(c.id)}
                      aria-label="Delete comment"
                      className="p-1 rounded-lg text-[var(--text-subtle)] hover:text-[var(--bad)] hover:bg-[var(--bad-soft)] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <p className="text-xs sm:text-sm text-[var(--text)] leading-relaxed">{c.body}</p>

                <button
                  type="button"
                  disabled={voted}
                  onClick={() => void handleHelpful(c.id)}
                  className={`inline-flex items-center gap-1 text-[11px] font-bold transition-colors ${
                    voted
                      ? 'text-[var(--accent)] cursor-default'
                      : 'text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer'
                  }`}
                >
                  <ThumbsUp className="w-3 h-3" />
                  {voted ? 'Helpful' : 'Helpful'} ({c.helpfulVotes})
                </button>
              </div>
            )
          })}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3 rounded-2xl bg-[var(--surface-muted)]/60 border border-[var(--border)] space-y-2.5"
      >
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Comment type">
          {KIND_OPTIONS.map(({ id, icon: Icon, label }) => {
            const active = kind === id
            const meta = COMMENT_KIND_META[id]
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => setKind(id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                  active
                    ? 'border-transparent shadow-xs'
                    : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)]'
                }`}
                style={active ? { backgroundColor: meta.bg, color: meta.color } : undefined}
              >
                <Icon className="w-3 h-3" />
                {label}
              </button>
            )
          })}
        </div>

        {error && (
          <p role="alert" className="text-[11px] font-bold text-[var(--bad)]">
            {error}
          </p>
        )}

        <textarea
          rows={2}
          maxLength={800}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={
            kind === 'helpful_tip'
              ? 'Share a safer detour, entrance tip, or timing advice...'
              : kind === 'confirm_issue'
                ? 'Confirm if this hazard is still affecting access...'
                : kind === 'fixed_update'
                  ? 'Let neighbours know if the issue appears cleared...'
                  : 'Add helpful context or feedback on this report...'
          }
          className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-medium focus:border-[var(--accent)] focus:outline-none resize-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          {!session ? (
            <input
              type="text"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Your name (optional)"
              aria-label="Your name"
              className="flex-1 min-w-[140px] px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-medium"
            />
          ) : (
            <span className="text-[11px] font-semibold text-[var(--text-subtle)]">
              Commenting as <strong>{session.name}</strong>
            </span>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-extrabold hover:bg-[var(--accent-hover)] disabled:opacity-60 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {submitting ? 'Posting...' : 'Post Comment'}
          </button>
        </div>
      </form>
    </div>
  )
}
