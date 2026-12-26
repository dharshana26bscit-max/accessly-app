import {
  ArrowLeft,
  Hash,
  MapPin,
  MessageCircle,
  MessagesSquare,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { NEIGHBOURHOODS } from '../data/seed'
import type { AuthSession, DiscussionThread, DiscussionTopic } from '../types'
import { getInitials } from '../utils/auth'
import {
  DISCUSSION_TOPICS,
  TOPIC_STYLE,
  addDiscussionReply,
  adminTogglePinDiscussion,
  createDiscussion,
  deleteDiscussion,
  deleteDiscussionReply,
  fetchDiscussionDetail,
  fetchDiscussions,
  upvoteDiscussion,
  upvoteDiscussionReply,
} from '../utils/discussions'
import { formatRelativeDate } from '../utils/submissions'

interface DiscussionsViewProps {
  session: AuthSession | null
  defaultNeighbourhood: string
  onNotify: (msg: string) => void
}

const SUGGESTED_TAGS = [
  'Crosswalks',
  'Ramps',
  'Quiet zone',
  'Audio cues',
  'Seating',
  'Small business',
  'Shade',
  'Lighting',
]

export function DiscussionsView({
  session,
  defaultNeighbourhood,
  onNotify,
}: DiscussionsViewProps) {
  const validDefaultArea =
    defaultNeighbourhood === 'All Areas' ? 'Maplewood' : defaultNeighbourhood

  const [threads, setThreads] = useState<DiscussionThread[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Filters
  const [topicFilter, setTopicFilter] = useState<DiscussionTopic | 'all'>('all')
  const [areaFilter, setAreaFilter] = useState<string>('All Areas')
  const [sortBy, setSortBy] = useState<'active' | 'top' | 'newest'>('active')
  const [query, setQuery] = useState('')

  // Upvote tracking (prevents accidental double-clicks in session)
  const [upvotedThreadIds, setUpvotedThreadIds] = useState<string[]>([])
  const [upvotedReplyIds, setUpvotedReplyIds] = useState<string[]>([])

  // Composer modal
  const [composerOpen, setComposerOpen] = useState(false)
  const [draftTitle, setDraftTitle] = useState('')
  const [draftTopic, setDraftTopic] = useState<DiscussionTopic>('Ramps & Entrances')
  const [draftArea, setDraftArea] = useState(validDefaultArea)
  const [draftTags, setDraftTags] = useState<string[]>([])
  const [tagInput, setTagInput] = useState('')
  const [draftBody, setDraftBody] = useState('')
  const [guestName, setGuestName] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Thread detail view
  const [activeThread, setActiveThread] = useState<DiscussionThread | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [replyGuestName, setReplyGuestName] = useState('')
  const [replyError, setReplyError] = useState<string | null>(null)
  const [replyBusy, setReplyBusy] = useState(false)
  const [confirmDeleteThread, setConfirmDeleteThread] = useState(false)

  const isAdmin = session?.role === 'Administrator'

  const loadThreads = useCallback(async () => {
    setLoading(true)
    setError(null)
    const res = await fetchDiscussions({ sort: sortBy })
    if (!res.ok) {
      setError(res.error)
      setLoading(false)
      return
    }
    setThreads(res.discussions)
    setLoading(false)
  }, [sortBy])

  useEffect(() => {
    let active = true
    void fetchDiscussions({ sort: sortBy }).then((res) => {
      if (!active) return
      if (!res.ok) {
        setError(res.error)
        setLoading(false)
        return
      }
      setThreads(res.discussions)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [sortBy])

  // Close composer/detail with Escape
  useEffect(() => {
    if (!composerOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setComposerOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [composerOpen])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = threads.filter((t) => {
      if (topicFilter !== 'all' && t.topic !== topicFilter) return false
      if (areaFilter !== 'All Areas' && t.neighbourhood !== areaFilter) return false
      if (!q) return true
      return (
        t.title.toLowerCase().includes(q) ||
        t.body.toLowerCase().includes(q) ||
        t.authorName.toLowerCase().includes(q) ||
        t.topic.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q))
      )
    })
    return list
  }, [threads, topicFilter, areaFilter, query])

  const totalReplies = threads.reduce((s, t) => s + t.replyCount, 0)
  const totalVotes = threads.reduce((s, t) => s + t.upvotes, 0)
  const pinnedCount = threads.filter((t) => t.pinned).length

  const openThreadDetail = async (thread: DiscussionThread) => {
    setActiveThread(thread)
    setDetailLoading(true)
    setReplyError(null)
    setConfirmDeleteThread(false)
    const res = await fetchDiscussionDetail(thread.id)
    setDetailLoading(false)
    if (res.ok) {
      setActiveThread(res.discussion)
    } else {
      onNotify(res.error)
    }
  }

  const syncThreadInList = (updated: DiscussionThread) => {
    setThreads((prev) => {
      const exists = prev.some((t) => t.id === updated.id)
      const next = exists
        ? prev.map((t) => (t.id === updated.id ? { ...t, ...updated } : t))
        : [updated, ...prev]
      return next.sort((a, b) => Number(b.pinned) - Number(a.pinned))
    })
  }

  const handleAddTag = (raw: string) => {
    const clean = raw.replace(/,/g, '').trim().slice(0, 28)
    if (!clean) return
    if (draftTags.includes(clean) || draftTags.length >= 4) return
    setDraftTags((prev) => [...prev, clean])
    setTagInput('')
  }

  const handleCreateThread = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (draftTitle.trim().length < 6) {
      setFormError('Please enter a clear title (at least 6 characters).')
      return
    }
    if (draftBody.trim().length < 15) {
      setFormError('Share a bit more detail about your suggestion (at least 15 characters).')
      return
    }

    setSubmitting(true)
    try {
      const res = await createDiscussion({
        title: draftTitle.trim(),
        body: draftBody.trim(),
        topic: draftTopic,
        neighbourhood: draftArea,
        tags: draftTags,
        authorName: session ? undefined : guestName.trim() || undefined,
      })
      if (!res.ok) {
        setFormError(res.error)
        return
      }
      setThreads((prev) => [res.discussion, ...prev])
      setComposerOpen(false)
      setDraftTitle('')
      setDraftBody('')
      setDraftTags([])
      setTagInput('')
      setGuestName('')
      setActiveThread(res.discussion)
      onNotify('Discussion posted to community!')
    } finally {
      setSubmitting(false)
    }
  }

  const handleUpvoteThread = async (threadId: string) => {
    if (upvotedThreadIds.includes(threadId)) return
    const res = await upvoteDiscussion(threadId)
    if (!res.ok) {
      onNotify(res.error)
      return
    }
    setUpvotedThreadIds((prev) => [...prev, threadId])
    setThreads((prev) =>
      prev.map((t) => (t.id === threadId ? { ...t, upvotes: res.upvotes } : t)),
    )
    setActiveThread((prev) =>
      prev && prev.id === threadId ? { ...prev, upvotes: res.upvotes } : prev,
    )
  }

  const handlePostReply = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeThread) return
    setReplyError(null)
    if (replyText.trim().length < 3) {
      setReplyError('Please write at least 3 characters.')
      return
    }

    setReplyBusy(true)
    try {
      const res = await addDiscussionReply(activeThread.id, {
        body: replyText.trim(),
        authorName: session ? undefined : replyGuestName.trim() || undefined,
      })
      if (!res.ok) {
        setReplyError(res.error)
        return
      }
      setActiveThread(res.discussion)
      syncThreadInList(res.discussion)
      setReplyText('')
      setReplyGuestName('')
      onNotify('Reply added!')
    } finally {
      setReplyBusy(false)
    }
  }

  const handleUpvoteReply = async (replyId: string) => {
    if (upvotedReplyIds.includes(replyId)) return
    const res = await upvoteDiscussionReply(replyId)
    if (!res.ok) {
      onNotify(res.error)
      return
    }
    setUpvotedReplyIds((prev) => [...prev, replyId])
    setActiveThread((prev) => {
      if (!prev || !prev.replies) return prev
      return {
        ...prev,
        replies: prev.replies.map((r) =>
          r.id === replyId ? { ...r, upvotes: res.upvotes } : r,
        ),
      }
    })
  }

  const handleTogglePin = async (threadId: string) => {
    const res = await adminTogglePinDiscussion(threadId)
    if (!res.ok) {
      onNotify(res.error)
      return
    }
    setActiveThread(res.discussion)
    syncThreadInList(res.discussion)
    onNotify(res.discussion.pinned ? 'Thread pinned to top' : 'Thread unpinned')
  }

  const handleDeleteThread = async (threadId: string) => {
    const res = await deleteDiscussion(threadId)
    if (!res.ok) {
      onNotify(res.error)
      return
    }
    setThreads((prev) => prev.filter((t) => t.id !== threadId))
    setActiveThread(null)
    setConfirmDeleteThread(false)
    onNotify('Discussion deleted')
  }

  const handleDeleteReply = async (replyId: string) => {
    const res = await deleteDiscussionReply(replyId)
    if (!res.ok) {
      onNotify(res.error)
      return
    }
    if (res.discussion) {
      setActiveThread(res.discussion)
      syncThreadInList(res.discussion)
    }
    onNotify('Reply removed')
  }

  // THREAD DETAIL VIEW
  if (activeThread) {
    const style = TOPIC_STYLE[activeThread.topic] ?? TOPIC_STYLE['Policy & Ideas']
    const canDeleteThread =
      isAdmin || (session && activeThread.userId === session.userId)
    const threadUpvoted = upvotedThreadIds.includes(activeThread.id)

    return (
      <div className="space-y-5 pb-8 animate-fade-in">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveThread(null)
              setConfirmDeleteThread(false)
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-extrabold hover:border-[var(--accent)] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            All Discussions
          </button>

          <div className="flex items-center gap-2">
            {isAdmin && (
              <button
                type="button"
                onClick={() => void handleTogglePin(activeThread.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                  activeThread.pinned
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]'
                    : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)]'
                }`}
              >
                <Pin className="w-3.5 h-3.5" />
                {activeThread.pinned ? 'Unpin' : 'Pin'}
              </button>
            )}
            {canDeleteThread &&
              (confirmDeleteThread ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteThread(false)}
                    className="px-2.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteThread(activeThread.id)}
                    className="px-3 py-2 rounded-xl bg-[var(--bad)] text-white text-xs font-extrabold cursor-pointer"
                  >
                    Confirm Delete
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteThread(true)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[var(--border)] text-xs font-bold text-[var(--bad)] hover:bg-[var(--bad-soft)] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              ))}
          </div>
        </div>

        {/* Main Post Card */}
        <article className="app-card rounded-[2rem] p-5 sm:p-7 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {activeThread.pinned && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[10.5px] font-extrabold uppercase tracking-wider">
                <Pin className="w-3 h-3" />
                Pinned
              </span>
            )}
            <span
              className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold"
              style={{ backgroundColor: style.bg, color: style.color }}
            >
              {activeThread.topic}
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-muted)]">
              <MapPin className="w-3.5 h-3.5" />
              {activeThread.neighbourhood}
            </span>
          </div>

          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight leading-snug">
            {activeThread.title}
          </h1>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] font-extrabold text-xs flex items-center justify-center shrink-0">
              {getInitials(activeThread.authorName)}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-extrabold">{activeThread.authorName}</span>
                <span
                  className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                    activeThread.authorRole === 'Administrator'
                      ? 'bg-[#0f172a] text-[#7de2d1]'
                      : 'bg-[var(--surface-muted)] text-[var(--text-muted)]'
                  }`}
                >
                  {activeThread.authorRole}
                </span>
              </div>
              <div className="text-xs text-[var(--text-subtle)]">
                Posted {formatRelativeDate(activeThread.createdAt)}
              </div>
            </div>
          </div>

          <p className="text-sm sm:text-base text-[var(--text)] leading-relaxed whitespace-pre-line">
            {activeThread.body}
          </p>

          {activeThread.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {activeThread.tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-semibold text-[var(--text-muted)]"
                >
                  <Hash className="w-3 h-3" />
                  {tag}
                </span>
              ))}
            </div>
          )}

          <div className="flex items-center gap-3 pt-3 border-t border-[var(--border)]">
            <button
              type="button"
              disabled={threadUpvoted}
              onClick={() => void handleUpvoteThread(activeThread.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold border transition-colors ${
                threadUpvoted
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)] cursor-default'
                  : 'bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] cursor-pointer'
              }`}
            >
              <ThumbsUp className="w-4 h-4" />
              {threadUpvoted ? 'Supported' : 'Support Idea'} ({activeThread.upvotes})
            </button>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-muted)]">
              <MessageCircle className="w-4 h-4" />
              {activeThread.replies?.length ?? activeThread.replyCount} repl
              {(activeThread.replies?.length ?? activeThread.replyCount) === 1 ? 'y' : 'ies'}
            </span>
          </div>
        </article>

        {/* Replies Thread */}
        <section aria-label="Community replies" className="space-y-3">
          <h2 className="text-base font-extrabold px-1">
            Replies ({activeThread.replies?.length ?? activeThread.replyCount})
          </h2>

          {detailLoading && !activeThread.replies ? (
            <div className="app-card rounded-3xl p-6 text-center text-sm text-[var(--text-muted)]">
              Loading replies...
            </div>
          ) : (activeThread.replies ?? []).length === 0 ? (
            <div className="app-card rounded-3xl p-6 text-center text-sm text-[var(--text-muted)]">
              No replies yet. Be the first neighbour to add a suggestion!
            </div>
          ) : (
            <div className="space-y-2.5">
              {(activeThread.replies ?? []).map((reply) => {
                const upvoted = upvotedReplyIds.includes(reply.id)
                const canDeleteReply =
                  isAdmin || (session && reply.userId === session.userId)
                return (
                  <article
                    key={reply.id}
                    className={`app-card rounded-2xl p-4 sm:p-5 space-y-2.5 ${
                      reply.isOfficial ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)]/25' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[var(--surface-muted)] text-[var(--text)] font-extrabold text-[11px] flex items-center justify-center shrink-0">
                          {getInitials(reply.authorName)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs sm:text-sm font-extrabold truncate">
                              {reply.authorName}
                            </span>
                            {reply.isOfficial ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[10px] font-extrabold">
                                <ShieldCheck className="w-3 h-3" />
                                Official
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--surface-muted)] text-[var(--text-muted)]">
                                {reply.authorRole}
                              </span>
                            )}
                            <span className="text-[11px] text-[var(--text-subtle)]">
                              · {formatRelativeDate(reply.createdAt)}
                            </span>
                          </div>
                        </div>
                      </div>

                      {canDeleteReply && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteReply(reply.id)}
                          aria-label="Delete reply"
                          className="p-1.5 rounded-lg text-[var(--text-subtle)] hover:text-[var(--bad)] hover:bg-[var(--bad-soft)] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <p className="text-sm text-[var(--text)] leading-relaxed whitespace-pre-line">
                      {reply.body}
                    </p>

                    <button
                      type="button"
                      disabled={upvoted}
                      onClick={() => void handleUpvoteReply(reply.id)}
                      className={`inline-flex items-center gap-1 text-xs font-bold transition-colors ${
                        upvoted
                          ? 'text-[var(--accent)] cursor-default'
                          : 'text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer'
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      {upvoted ? 'Helpful' : 'Helpful'} ({reply.upvotes})
                    </button>
                  </article>
                )
              })}
            </div>
          )}

          {/* Reply Composer */}
          <form onSubmit={handlePostReply} className="app-card rounded-3xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="discussion-reply-input" className="text-sm font-extrabold">
                Add your reply
              </label>
              <span className="text-[11px] text-[var(--text-subtle)]">
                {replyText.length}/1200
              </span>
            </div>

            {replyError && (
              <p role="alert" className="text-xs font-bold text-[var(--bad)] bg-[var(--bad-soft)] p-2.5 rounded-xl">
                {replyError}
              </p>
            )}

            <textarea
              id="discussion-reply-input"
              rows={3}
              maxLength={1200}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Share a tip, agree with an intersection priority, or suggest a solution..."
              className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none resize-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {!session ? (
                <input
                  type="text"
                  value={replyGuestName}
                  onChange={(e) => setReplyGuestName(e.target.value)}
                  placeholder="Your name (optional)"
                  aria-label="Your name"
                  className="flex-1 min-w-[160px] px-3 py-2 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-medium"
                />
              ) : (
                <span className="text-xs font-semibold text-[var(--text-subtle)]">
                  Posting as <strong>{session.name}</strong>
                  {isAdmin ? ' (Official Admin)' : ''}
                </span>
              )}

              <button
                type="submit"
                disabled={replyBusy}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-extrabold hover:bg-[var(--accent-hover)] disabled:opacity-60 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {replyBusy ? 'Posting...' : 'Post Reply'}
              </button>
            </div>
          </form>
        </section>
      </div>
    )
  }

  // MAIN DISCUSSIONS LIST
  return (
    <div className="space-y-5 pb-8 animate-fade-in">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent)] mb-1">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Community Discussion · Ideas & Solutions
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
            Accessibility suggestions
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Collaborate with neighbours, caregivers, and local venues on practical improvements.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadThreads()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold hover:border-[var(--accent)]/50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setFormError(null)
              setComposerOpen(true)
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-extrabold hover:bg-[var(--accent-hover)] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Start Discussion
          </button>
        </div>
      </header>

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="app-card rounded-2xl p-3.5">
          <div className="text-2xl font-extrabold leading-none">{threads.length}</div>
          <div className="text-[11px] font-bold text-[var(--text-muted)] mt-1">Discussions</div>
        </div>
        <div className="app-card rounded-2xl p-3.5">
          <div className="text-2xl font-extrabold leading-none text-[var(--accent)]">{totalReplies}</div>
          <div className="text-[11px] font-bold text-[var(--text-muted)] mt-1">Replies</div>
        </div>
        <div className="app-card rounded-2xl p-3.5">
          <div className="text-2xl font-extrabold leading-none text-[var(--good)]">{totalVotes}</div>
          <div className="text-[11px] font-bold text-[var(--text-muted)] mt-1">Support Votes</div>
        </div>
        <div className="app-card rounded-2xl p-3.5">
          <div className="text-2xl font-extrabold leading-none text-[var(--info)]">{pinnedCount}</div>
          <div className="text-[11px] font-bold text-[var(--text-muted)] mt-1">Pinned Topics</div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <section aria-label="Filter discussions" className="app-card rounded-[1.75rem] p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-6 relative">
            <Search className="w-4 h-4 text-[var(--text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ideas, intersections, tags, or authors..."
              aria-label="Search discussions"
              className="w-full pl-10 pr-8 py-2.5 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
          <select
            aria-label="Filter by neighbourhood"
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            className="sm:col-span-3 px-3 py-2.5 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-bold"
          >
            {NEIGHBOURHOODS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <select
            aria-label="Sort discussions"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'active' | 'top' | 'newest')}
            className="sm:col-span-3 px-3 py-2.5 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-bold"
          >
            <option value="active">Most Active</option>
            <option value="top">Top Supported</option>
            <option value="newest">Newest First</option>
          </select>
        </div>

        {/* Topic Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => setTopicFilter('all')}
            className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border transition-colors cursor-pointer ${
              topicFilter === 'all'
                ? 'bg-[var(--text)] text-[var(--surface)] border-[var(--text)]'
                : 'bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)]'
            }`}
          >
            All Topics
          </button>
          {DISCUSSION_TOPICS.map((topic) => {
            const active = topicFilter === topic
            return (
              <button
                key={topic}
                type="button"
                onClick={() => setTopicFilter(active ? 'all' : topic)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                    : 'bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)] hover:border-[var(--accent)]/50'
                }`}
              >
                {topic}
              </button>
            )
          })}
        </div>
      </section>

      {error && (
        <div className="p-4 rounded-2xl bg-[var(--warn-soft)] text-[var(--warn)] text-sm font-semibold">
          {error}
        </div>
      )}

      {/* Threads List */}
      {loading ? (
        <div className="app-card rounded-3xl p-10 text-center text-sm text-[var(--text-muted)]">
          Loading community discussions...
        </div>
      ) : filtered.length === 0 ? (
        <div className="app-card rounded-3xl p-10 text-center space-y-3">
          <MessagesSquare className="w-9 h-9 text-[var(--text-subtle)] mx-auto" />
          <div>
            <h2 className="text-base font-extrabold">No discussions match those filters</h2>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Start a new conversation to share an accessibility idea with your neighbourhood.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-extrabold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Start First Discussion
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((thread) => {
            const style = TOPIC_STYLE[thread.topic] ?? TOPIC_STYLE['Policy & Ideas']
            const upvoted = upvotedThreadIds.includes(thread.id)
            return (
              <article
                key={thread.id}
                className={`app-card rounded-3xl p-4 sm:p-5 transition-all hover:border-[var(--accent)]/50 space-y-3 ${
                  thread.pinned ? 'border-[var(--accent)]/40' : ''
                }`}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  {thread.pinned && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[10px] font-extrabold uppercase tracking-wider">
                      <Pin className="w-2.5 h-2.5" />
                      Pinned
                    </span>
                  )}
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold"
                    style={{ backgroundColor: style.bg, color: style.color }}
                  >
                    {thread.topic}
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--text-subtle)]">
                    · {thread.neighbourhood} · {formatRelativeDate(thread.updatedAt)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => void openThreadDetail(thread)}
                  className="w-full text-left space-y-1.5 cursor-pointer group"
                >
                  <h2 className="text-base sm:text-lg font-extrabold leading-snug group-hover:text-[var(--accent)] transition-colors">
                    {thread.title}
                  </h2>
                  <p className="text-sm text-[var(--text-muted)] line-clamp-2 leading-relaxed">
                    {thread.body}
                  </p>
                </button>

                {thread.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {thread.tags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--surface-muted)] border border-[var(--border)] text-[11px] font-semibold text-[var(--text-muted)]"
                      >
                        <Hash className="w-2.5 h-2.5" />
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-extrabold text-[var(--text)]">{thread.authorName}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        thread.authorRole === 'Administrator'
                          ? 'bg-[#0f172a] text-[#7de2d1]'
                          : 'bg-[var(--surface-muted)] text-[var(--text-muted)]'
                      }`}
                    >
                      {thread.authorRole}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={upvoted}
                      onClick={() => void handleUpvoteThread(thread.id)}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                        upvoted
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)] cursor-default'
                          : 'bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer'
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      {thread.upvotes}
                    </button>
                    <button
                      type="button"
                      onClick={() => void openThreadDetail(thread)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-extrabold hover:opacity-90 cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      {thread.replyCount} {thread.replyCount === 1 ? 'Reply' : 'Replies'}
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* NEW DISCUSSION MODAL */}
      {composerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-disc-title"
          onClick={() => setComposerOpen(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs p-0 sm:p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-xl rounded-t-[2rem] sm:rounded-[2rem] bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-float)] p-5 sm:p-6 animate-slide-up max-h-[90vh] overflow-y-auto space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="new-disc-title" className="text-lg font-extrabold leading-tight">
                  Share an accessibility suggestion
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Start a constructive thread with neighbours and administrators.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                aria-label="Close new discussion form"
                className="p-2 rounded-full border border-[var(--border)] text-[var(--text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <p role="alert" className="text-xs font-bold text-[var(--bad)] bg-[var(--bad-soft)] p-3 rounded-xl">
                {formError}
              </p>
            )}

            <form onSubmit={handleCreateThread} className="space-y-3.5" noValidate>
              <div>
                <label htmlFor="disc-title" className="block text-xs font-bold mb-1">
                  Title
                </label>
                <input
                  id="disc-title"
                  type="text"
                  maxLength={140}
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="e.g., Add contrast paint edges on park steps"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="disc-topic" className="block text-xs font-bold mb-1">
                    Topic
                  </label>
                  <select
                    id="disc-topic"
                    value={draftTopic}
                    onChange={(e) => setDraftTopic(e.target.value as DiscussionTopic)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium"
                  >
                    {DISCUSSION_TOPICS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="disc-area" className="block text-xs font-bold mb-1">
                    Neighbourhood
                  </label>
                  <select
                    id="disc-area"
                    value={draftArea}
                    onChange={(e) => setDraftArea(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium"
                  >
                    {NEIGHBOURHOODS.filter((n) => n !== 'All Areas').map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="disc-body" className="text-xs font-bold">
                    Suggestion or question
                  </label>
                  <span className="text-[11px] text-[var(--text-subtle)]">
                    {draftBody.length}/2000
                  </span>
                </div>
                <textarea
                  id="disc-body"
                  rows={4}
                  maxLength={2000}
                  value={draftBody}
                  onChange={(e) => setDraftBody(e.target.value)}
                  placeholder="Describe your idea, who it helps, and invite feedback from neighbours..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none resize-none"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">Tags (up to 4)</span>
                  <span className="text-[11px] text-[var(--text-subtle)]">
                    {draftTags.length}/4
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault()
                        handleAddTag(tagInput)
                      }
                    }}
                    placeholder="Add custom tag & press Enter"
                    className="flex-1 px-3 py-2 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-medium"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddTag(tagInput)}
                    className="px-3 py-2 rounded-xl border border-[var(--border-strong)] text-xs font-bold cursor-pointer"
                  >
                    Add
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SUGGESTED_TAGS.map((tag) => {
                    const active = draftTags.includes(tag)
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          active
                            ? setDraftTags((prev) => prev.filter((t) => t !== tag))
                            : handleAddTag(tag)
                        }
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                            : 'bg-[var(--surface-muted)] text-[var(--text-muted)] border-[var(--border)]'
                        }`}
                      >
                        #{tag}
                      </button>
                    )
                  })}
                </div>
              </div>

              {!session && (
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Your display name (optional)"
                  aria-label="Your display name"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-medium"
                />
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-extrabold hover:bg-[var(--accent-hover)] disabled:opacity-60 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                {submitting ? 'Publishing...' : 'Publish Discussion'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
