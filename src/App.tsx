import { useCallback, useEffect, useRef, useState } from 'react'
import { AccessibilityDrawer } from './components/AccessibilityDrawer'
import { AdminDashboardView } from './components/AdminDashboardView'
import { AuditView } from './components/AuditView'
import { AuthView } from './components/AuthView'
import { CommunityView } from './components/CommunityView'
import { DiscussionsView } from './components/DiscussionsView'
import { ExploreView } from './components/ExploreView'
import { FeedbackView } from './components/FeedbackView'
import { HomeView } from './components/HomeView'
import { NavShell } from './components/NavShell'
import { NotificationsDrawer } from './components/NotificationsDrawer'
import { PlaceDetailModal } from './components/PlaceDetailModal'
import { ProfileView } from './components/ProfileView'
import { ProgressView } from './components/ProgressView'
import { ReportBarrierModal } from './components/ReportBarrierModal'
import { ReportTrackerModal } from './components/ReportTracker'
import { Toast } from './components/Toast'
import { FEATURE_META, INITIAL_STATE } from './data/seed'
import type {
  AccessibilitySettings,
  AccessibilitySubmission,
  AppNotification,
  AppState,
  AuditRating,
  AuditRecord,
  AuthSession,
  FeatureKey,
  IssueSubtype,
  Place,
  PlaceCategory,
  Severity,
  TabId,
} from './types'
import { fetchCurrentSession, logoutFromBackend } from './utils/auth'
import {
  fetchUserBookmarks,
  loadGuestBookmarkIds,
  saveGuestBookmarkIds,
  toggleBookmarkOnServer,
} from './utils/bookmarks'
import {
  addPlaceReviewInDb,
  createPlaceInDb,
  createUpdateInDb,
  fetchPlacesFromDb,
  fetchPreferencesFromDb,
  fetchUpdatesFromDb,
  savePreferencesToDb,
  toggleSavedPlaceInDb,
  updateCommunityUpdateInDb,
  verifyPlaceInDb,
} from './utils/communityData'
import { clearState, loadState, saveState } from './utils/storage'
import {
  deleteAuditFromDb,
  dismissNotification,
  fetchAuditsFromDb,
  fetchNotifications,
  loadRecentTrackingCodes,
  markAllNotificationsRead,
  markNotificationRead,
  saveAuditToDb,
} from './utils/submissions'

export function App() {
  const [state, setState] = useState<AppState>(() => loadState())
  const [session, setSession] = useState<AuthSession | null>(null)
  const [authChecking, setAuthChecking] = useState(true)
  const [authScreenOpen, setAuthScreenOpen] = useState(true)
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [activeTab, setActiveTab] = useState<TabId>('home')
  const [exploreFeature, setExploreFeature] = useState<FeatureKey | 'all'>('all')
  const [exploreKey, setExploreKey] = useState(0)
  const [feedbackType, setFeedbackType] = useState<'feedback' | 'complaint'>('feedback')
  const [feedbackKey, setFeedbackKey] = useState(0)
  const [reportsLayout, setReportsLayout] = useState<'list' | 'map'>('list')
  const [reportsKey, setReportsKey] = useState(0)
  const [openPlaceId, setOpenPlaceId] = useState<string | null>(null)
  const [auditInitialPlaceId, setAuditInitialPlaceId] = useState<string | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportSubtype, setReportSubtype] = useState<IssueSubtype>('damaged_footpath')
  const [reportKey, setReportKey] = useState(0)
  const [trackerOpen, setTrackerOpen] = useState(false)
  const [trackerCode, setTrackerCode] = useState('')
  const [trackerKey, setTrackerKey] = useState(0)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [notifLoading, setNotifLoading] = useState(false)
  const [bookmarkedReportIds, setBookmarkedReportIds] = useState<string[]>(() =>
    loadGuestBookmarkIds(),
  )
  const seenNotifIds = useRef<Set<string>>(new Set())
  const initialNotifLoaded = useRef(false)
  const [a11yOpen, setA11yOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<number | null>(null)

  // Restore HttpOnly SQLite session & persisted places, audits, updates, and preferences on startup
  useEffect(() => {
    let active = true
    void Promise.all([
      fetchCurrentSession(),
      fetchAuditsFromDb(),
      fetchPlacesFromDb(),
      fetchUpdatesFromDb(),
    ]).then(([existing, dbAudits, dbPlaces, dbUpdates]) => {
      if (!active) return
      if (existing) {
        setSession(existing)
        setAuthScreenOpen(false)
        setActiveTab(existing.role === 'Administrator' ? 'admin' : 'home')
        void fetchPreferencesFromDb().then((prefs) => {
          if (!active || !prefs) return
          setState((prev) => ({
            ...prev,
            neighbourhood: prefs.neighbourhood,
            settings: prefs.settings,
          }))
        })
      }
      setState((prev) => {
        let next = prev
        if (dbAudits && dbAudits.length > 0) {
          const seen = new Set(dbAudits.map((a) => a.id))
          next = {
            ...next,
            audits: [...dbAudits, ...next.audits.filter((a) => !seen.has(a.id))],
          }
        }
        if (dbPlaces) {
          next = {
            ...next,
            places: dbPlaces.places.length > 0 ? dbPlaces.places : next.places,
            savedPlaceIds: existing ? dbPlaces.savedPlaceIds : next.savedPlaceIds,
            verifiedPlaceIds: existing ? dbPlaces.verifiedPlaceIds : next.verifiedPlaceIds,
          }
        }
        if (dbUpdates && dbUpdates.length > 0) {
          next = { ...next, updates: dbUpdates }
        }
        return next
      })
      setAuthChecking(false)
    })
    return () => {
      active = false
    }
  }, [])

  // Persist offline to localStorage
  useEffect(() => {
    saveState(state)
  }, [state])

  // Apply real accessibility settings onto <html>
  useEffect(() => {
    const root = document.documentElement
    root.setAttribute('data-theme', state.settings.theme)
    root.setAttribute('data-contrast', state.settings.highContrast ? 'high' : 'normal')
    root.setAttribute('data-text-scale', state.settings.largeText ? 'large' : 'normal')
    root.setAttribute('data-motion', state.settings.reducedMotion ? 'reduced' : 'normal')
    root.setAttribute(
      'data-spacing',
      state.settings.comfortableSpacing ? 'comfortable' : 'normal',
    )
  }, [state.settings])

  const activeA11yCount = [
    state.settings.theme === 'dark',
    state.settings.largeText,
    state.settings.highContrast,
    state.settings.reducedMotion,
    Boolean(state.settings.comfortableSpacing),
  ].filter(Boolean).length

  const handleOpenExploreWithFeature = (feature: FeatureKey | 'all') => {
    setExploreFeature(feature)
    setExploreKey((k) => k + 1)
    setActiveTab('explore')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const showToast = useCallback((message: string) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    setToast(message)
    toastTimer.current = window.setTimeout(() => setToast(null), 3200)
  }, [])

  const loadNotifications = useCallback(
    async (announceNew = false) => {
      setNotifLoading(true)
      const codes = loadRecentTrackingCodes()
      const res = await fetchNotifications(codes)
      setNotifLoading(false)
      if (!res) return
      if (announceNew && initialNotifLoaded.current) {
        const fresh = res.notifications.find(
          (n) => !n.isRead && !seenNotifIds.current.has(n.id),
        )
        if (fresh) {
          showToast(`Update: ${fresh.title}`)
        }
      }
      for (const n of res.notifications) seenNotifIds.current.add(n.id)
      initialNotifLoaded.current = true
      setNotifications(res.notifications)
    },
    [showToast],
  )

  // Initial load + gentle 20s polling for live report status notifications
  useEffect(() => {
    if (authChecking) return
    let active = true
    const run = async (announce: boolean) => {
      if (!active || document.visibilityState !== 'visible') return
      await loadNotifications(announce)
    }
    void run(false)
    const intervalId = window.setInterval(() => {
      void run(true)
    }, 20_000)
    return () => {
      active = false
      window.clearInterval(intervalId)
    }
  }, [authChecking, session?.userId, loadNotifications])

  const unreadNotificationsCount = notifications.filter((n) => !n.isRead).length

  const handleOpenNotification = (notif: AppNotification) => {
    if (!notif.isRead) {
      void markNotificationRead(notif.id)
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n)),
      )
    }
    setNotificationsOpen(false)
    openTracker(notif.referenceCode)
  }

  const handleMarkAllRead = () => {
    const codes = loadRecentTrackingCodes()
    void markAllNotificationsRead(codes)
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })))
    showToast('All notifications marked as read')
  }

  const handleDismissNotification = (id: string) => {
    void dismissNotification(id)
    setNotifications((prev) => prev.filter((n) => n.id !== id))
  }

  const openPlace = state.places.find((p) => p.id === openPlaceId) ?? null
  const activeBarriers = state.updates.filter((u) => u.type === 'barrier' && !u.resolved).length

  // Sync report bookmarks from SQLite when signed in, or localStorage for guests
  useEffect(() => {
    if (authChecking) return
    if (!session) {
      return
    }
    let active = true
    void fetchUserBookmarks().then((res) => {
      if (active && res) setBookmarkedReportIds(res.submissionIds)
    })
    return () => {
      active = false
    }
  }, [authChecking, session])

  const handleToggleReportBookmark = useCallback(
    async (submissionId: string, label?: string) => {
      if (session) {
        const res = await toggleBookmarkOnServer(submissionId)
        if (!res) {
          showToast('Could not update bookmark. Check server connection.')
          return
        }
        setBookmarkedReportIds(res.submissionIds)
        showToast(
          res.bookmarked
            ? `Bookmarked ${label ?? 'report'} in your account`
            : `Removed ${label ?? 'report'} from bookmarks`,
        )
      } else {
        setBookmarkedReportIds((prev) => {
          const exists = prev.includes(submissionId)
          const next = exists
            ? prev.filter((id) => id !== submissionId)
            : [submissionId, ...prev]
          saveGuestBookmarkIds(next)
          showToast(
            exists
              ? `Removed ${label ?? 'report'} from bookmarks`
              : `Bookmarked ${label ?? 'report'} on this device`,
          )
          return next
        })
      }
    },
    [session, showToast],
  )

  const handleToggleSave = (placeId: string) => {
    const place = state.places.find((p) => p.id === placeId)
    if (session) {
      void toggleSavedPlaceInDb(placeId).then((res) => {
        if (!res) return
        setState((prev) => ({ ...prev, savedPlaceIds: res.savedPlaceIds }))
        showToast(
          res.saved
            ? `Saved ${place?.name ?? 'place'} to your account`
            : `Removed ${place?.name ?? 'place'} from saved`,
        )
      })
      return
    }
    setState((prev) => {
      const exists = prev.savedPlaceIds.includes(placeId)
      const nextIds = exists
        ? prev.savedPlaceIds.filter((id) => id !== placeId)
        : [placeId, ...prev.savedPlaceIds]
      showToast(
        exists
          ? `Removed ${place?.name ?? 'place'} from saved`
          : `Saved ${place?.name ?? 'place'} for quick access`,
      )
      return { ...prev, savedPlaceIds: nextIds }
    })
  }

  const handleVerifyPlace = (placeId: string) => {
    if (state.verifiedPlaceIds.includes(placeId)) return
    setState((prev) => {
      const places = prev.places.map((p) =>
        p.id === placeId
          ? { ...p, verifications: p.verifications + 1, lastVerified: 'Just now' }
          : p,
      )
      showToast('Thanks! Place confirmed (+10 pts)')
      return {
        ...prev,
        places,
        verifiedPlaceIds: [...prev.verifiedPlaceIds, placeId],
      }
    })
    void verifyPlaceInDb(placeId).then((res) => {
      if (!res) return
      setState((prev) => ({
        ...prev,
        places: prev.places.map((p) => (p.id === placeId ? res.place : p)),
        verifiedPlaceIds:
          res.verifiedPlaceIds.length > 0
            ? res.verifiedPlaceIds
            : Array.from(new Set([...prev.verifiedPlaceIds, placeId])),
      }))
    })
  }

  const handleStartAuditForPlace = (place: Place) => {
    setOpenPlaceId(null)
    setAuditInitialPlaceId(place.id)
    setActiveTab('audit')
  }

  const handleSubmitAudit = (payload: {
    placeId?: string
    newPlace?: {
      name: string
      address: string
      category: PlaceCategory
      neighbourhood: string
    }
    ratings: Partial<Record<FeatureKey, AuditRating>>
    note: string
    barrierTags: string[]
    score: number
  }): AuditRecord => {
    const nowId = `aud-${Date.now()}`
    const yesFeatures = (Object.entries(payload.ratings) as [FeatureKey, AuditRating][])
      .filter(([, val]) => val === 'yes')
      .map(([key]) => key)

    const pointsEarned = 40 + (payload.note ? 10 : 0) + (payload.barrierTags.length > 0 ? 5 : 0)

    let targetPlace: Place | undefined
    if (payload.placeId) {
      targetPlace = state.places.find((p) => p.id === payload.placeId)
    }

    const newRecord: AuditRecord = {
      id: nowId,
      placeId: targetPlace?.id ?? `pl-${Date.now()}`,
      placeName: targetPlace?.name ?? payload.newPlace?.name ?? 'Local Spot',
      neighbourhood: targetPlace?.neighbourhood ?? payload.newPlace?.neighbourhood ?? 'Maplewood',
      category: targetPlace?.category ?? payload.newPlace?.category ?? 'Community',
      completedAt: 'Just now',
      score: payload.score,
      ratings: payload.ratings,
      note: payload.note,
      barrierTags: payload.barrierTags,
      pointsEarned,
    }

    const reviewTags =
      payload.barrierTags.length > 0
        ? payload.barrierTags.slice(0, 2)
        : yesFeatures.slice(0, 2).map((k) => FEATURE_META[k].shortLabel)
    const mapX = 25 + Math.round(Math.random() * 50)
    const mapY = 22 + Math.round(Math.random() * 52)
    const feedEntry = {
      id: `upd-${Date.now()}`,
      type: 'audit' as const,
      title: `Completed check-in (${payload.score}/100)`,
      location: newRecord.placeName,
      neighbourhood: newRecord.neighbourhood,
      description:
        payload.note ||
        (payload.barrierTags.length > 0
          ? `Flagged: ${payload.barrierTags.join(', ')}.`
          : 'Verified current access conditions and updated the community score.'),
      author: authorLabel,
      createdAt: 'Just now',
      confirmations: 1,
      confirmedByMe: false,
      submittedByMe: true,
      placeId: newRecord.placeId,
      score: payload.score,
    }

    setState((prev) => {
      let nextPlaces = prev.places

      if (targetPlace) {
        nextPlaces = prev.places.map((p) => {
          if (p.id !== targetPlace!.id) return p
          const blendedScore = Math.round((p.score * 2 + payload.score) / 3)
          const mergedFeatures = Array.from(new Set([...p.features, ...yesFeatures]))
          const newReview = {
            id: `rev-${Date.now()}`,
            author: authorLabel,
            date: 'Just now',
            score: payload.score,
            note: payload.note || 'Completed a fresh accessibility check-in.',
            tags: reviewTags,
          }
          return {
            ...p,
            score: blendedScore,
            verifications: p.verifications + 1,
            lastVerified: 'Just now',
            features: mergedFeatures,
            reviews: [newReview, ...p.reviews],
          }
        })
      } else if (payload.newPlace) {
        const created: Place = {
          id: newRecord.placeId,
          name: payload.newPlace.name,
          address: payload.newPlace.address,
          category: payload.newPlace.category,
          neighbourhood: payload.newPlace.neighbourhood,
          distanceKm: 0.5,
          score: payload.score,
          verifications: 1,
          lastVerified: 'Just now',
          features: yesFeatures.length > 0 ? yesFeatures : ['stepFree'],
          featureDetails: {},
          highlights: ['Community submitted'],
          mapX,
          mapY,
          reviews: [
            {
              id: `rev-${Date.now()}`,
              author: authorLabel,
              date: 'Just now',
              score: payload.score,
              note: payload.note || 'Added this spot to Accessly with a fresh check-in.',
              tags: yesFeatures.slice(0, 2).map((k) => FEATURE_META[k].shortLabel),
            },
          ],
        }
        nextPlaces = [created, ...prev.places]
      }

      return {
        ...prev,
        places: nextPlaces,
        audits: [newRecord, ...prev.audits],
        updates: [feedEntry, ...prev.updates],
      }
    })

    void saveAuditToDb(newRecord)
    if (targetPlace) {
      void addPlaceReviewInDb(targetPlace.id, {
        author: authorLabel,
        score: payload.score,
        note: payload.note || 'Completed a fresh accessibility check-in.',
        tags: reviewTags,
        yesFeatures,
      })
    } else if (payload.newPlace) {
      void createPlaceInDb({
        id: newRecord.placeId,
        name: payload.newPlace.name,
        address: payload.newPlace.address,
        category: payload.newPlace.category,
        neighbourhood: payload.newPlace.neighbourhood,
        score: payload.score,
        features: yesFeatures.length > 0 ? yesFeatures : ['stepFree'],
        highlights: ['Community submitted'],
        mapX,
        mapY,
        initialReview: {
          author: authorLabel,
          score: payload.score,
          note: payload.note || 'Added this spot to Accessly with a fresh check-in.',
          tags: yesFeatures.slice(0, 2).map((k) => FEATURE_META[k].shortLabel),
        },
      })
    }
    void createUpdateInDb(feedEntry)
    showToast(`Check-in saved to database! +${pointsEarned} pts`)
    return newRecord
  }

  const openTracker = (code = '') => {
    setTrackerCode(code)
    setTrackerKey((k) => k + 1)
    setTrackerOpen(true)
  }

  const openHazardReport = (subtype: IssueSubtype = 'damaged_footpath') => {
    setReportSubtype(subtype)
    setReportKey((k) => k + 1)
    setReportOpen(true)
  }

  const handleHazardSubmitted = (sub: AccessibilitySubmission) => {
    const severityForFeed: Severity =
      sub.severity === 'critical' ? 'high' : sub.severity
    const feedEntry = {
      id: `upd-${sub.id}`,
      type: 'barrier' as const,
      title: `[${sub.referenceCode}] ${sub.title}`,
      location: sub.location,
      neighbourhood: sub.neighbourhood,
      description: sub.description,
      author: sub.authorName,
      createdAt: 'Just now',
      confirmations: 1,
      confirmedByMe: false,
      submittedByMe: true,
      severity: severityForFeed,
      resolved: false,
    }
    setState((prev) => ({
      ...prev,
      updates: [feedEntry, ...prev.updates],
    }))
    void createUpdateInDb(feedEntry)
    showToast(`Report saved (${sub.referenceCode})! +25 pts`)
  }

  const handleResolveBarrier = (updateId: string) => {
    if (!session) {
      showToast('Sign in to update barrier resolution status')
      return
    }
    void updateCommunityUpdateInDb(updateId, { resolved: true }).then((updated) => {
      if (!updated) {
        showToast('Only the submitter or an administrator can resolve this update')
        return
      }
      setState((prev) => ({
        ...prev,
        updates: prev.updates.map((u) => (u.id === updateId ? updated : u)),
      }))
      showToast('Marked as resolved. Thanks for updating neighbours!')
    })
  }

  const handleReopenBarrier = (updateId: string) => {
    if (!session) {
      showToast('Sign in to reopen barrier status')
      return
    }
    void updateCommunityUpdateInDb(updateId, { resolved: false }).then((updated) => {
      if (!updated) {
        showToast('Only the submitter or an administrator can reopen this update')
        return
      }
      setState((prev) => ({
        ...prev,
        updates: prev.updates.map((u) => (u.id === updateId ? updated : u)),
      }))
      showToast('Barrier reopened for review')
    })
  }

  const handleDeleteUpdate = (updateId: string) => {
    setState((prev) => ({
      ...prev,
      updates: prev.updates.filter((u) => u.id !== updateId),
    }))
    showToast('Alert removed from community feed')
  }

  const handleDeleteAudit = (auditId: string) => {
    void deleteAuditFromDb(auditId)
    setState((prev) => ({
      ...prev,
      audits: prev.audits.filter((a) => a.id !== auditId),
    }))
    showToast('Check-in removed from database')
  }

  const handleUpdateSettings = (patch: Partial<AccessibilitySettings>) => {
    setState((prev) => {
      const nextSettings = { ...prev.settings, ...patch }
      if (session) {
        void savePreferencesToDb(prev.neighbourhood, nextSettings)
      }
      return {
        ...prev,
        settings: nextSettings,
      }
    })
  }

  const handleOpenAuth = (mode: 'login' | 'register') => {
    setAuthMode(mode)
    setAuthScreenOpen(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleAuthenticated = (nextSession: AuthSession, isNewAccount: boolean) => {
    setSession(nextSession)
    setAuthScreenOpen(false)
    setActiveTab(nextSession.role === 'Administrator' ? 'admin' : 'home')
    void Promise.all([fetchPlacesFromDb(), fetchPreferencesFromDb()]).then(
      ([dbPlaces, prefs]) => {
        setState((prev) => ({
          ...prev,
          places: dbPlaces && dbPlaces.places.length > 0 ? dbPlaces.places : prev.places,
          savedPlaceIds: dbPlaces ? dbPlaces.savedPlaceIds : prev.savedPlaceIds,
          verifiedPlaceIds: dbPlaces ? dbPlaces.verifiedPlaceIds : prev.verifiedPlaceIds,
          neighbourhood: prefs?.neighbourhood ?? (isNewAccount ? nextSession.neighbourhood : prev.neighbourhood),
          settings: prefs?.settings ?? prev.settings,
        }))
      },
    )
    if (isNewAccount) {
      setState((prev) => ({ ...prev, neighbourhood: nextSession.neighbourhood }))
      showToast(`Welcome to Accessly, ${nextSession.name.split(' ')[0]}! Account verified.`)
    } else if (nextSession.role === 'Administrator') {
      showToast(`Admin console unlocked for ${nextSession.name}`)
    } else {
      showToast(`Signed in as ${nextSession.name}`)
    }
  }

  const handleSignOut = () => {
    void logoutFromBackend()
    setSession(null)
    setAuthMode('login')
    setAuthScreenOpen(true)
    showToast('Signed out & session revoked')
  }

  const authorLabel = session ? session.name : 'You'

  const handleResetDemoData = () => {
    clearState()
    setState(INITIAL_STATE)
    showToast('Demo data restored')
  }

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] text-[var(--text-muted)] text-sm font-bold">
        Checking session with Accessly backend...
      </div>
    )
  }

  if (authScreenOpen) {
    return (
      <>
        <AuthView
          key={authMode}
          initialMode={authMode}
          activeA11yCount={activeA11yCount}
          onOpenA11y={() => setA11yOpen(true)}
          onAuthenticated={handleAuthenticated}
          onContinueAsGuest={() => {
            setAuthScreenOpen(false)
            setActiveTab('home')
          }}
        />
        <AccessibilityDrawer
          open={a11yOpen}
          settings={state.settings}
          onClose={() => setA11yOpen(false)}
          onUpdate={handleUpdateSettings}
        />
        <Toast message={toast} onDismiss={() => setToast(null)} />
      </>
    )
  }

  return (
    <NavShell
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      barrierCount={activeBarriers}
      activeA11yCount={activeA11yCount}
      unreadNotifications={unreadNotificationsCount}
      neighbourhood={state.neighbourhood}
      session={session}
      onOpenA11y={() => setA11yOpen(true)}
      onOpenNotifications={() => {
        setNotificationsOpen(true)
        void loadNotifications(false)
      }}
      onOpenReport={() => openHazardReport('damaged_footpath')}
      onOpenAuth={handleOpenAuth}
      onSignOut={handleSignOut}
    >
      {activeTab === 'admin' && session?.role === 'Administrator' && (
        <AdminDashboardView
          session={session}
          state={state}
          onResolveBarrier={handleResolveBarrier}
          onReopenBarrier={handleReopenBarrier}
          onDeleteUpdate={handleDeleteUpdate}
          onOpenPlace={(p) => setOpenPlaceId(p.id)}
          onOpenUserDashboard={() => setActiveTab('home')}
          onNotify={showToast}
        />
      )}

      {activeTab === 'home' && (
        <HomeView
          state={state}
          session={session}
          onSelectNeighbourhood={(n) => setState((prev) => ({ ...prev, neighbourhood: n }))}
          onUpdateSettings={handleUpdateSettings}
          onOpenExploreWithFeature={handleOpenExploreWithFeature}
          onOpenPlace={(p) => setOpenPlaceId(p.id)}
          onToggleSave={handleToggleSave}
          onStartAudit={() => {
            setAuditInitialPlaceId(null)
            setActiveTab('audit')
          }}
          onOpenCommunity={(layout = 'list') => {
            setReportsLayout(layout)
            setReportsKey((k) => k + 1)
            setActiveTab('community')
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
          onOpenDiscussions={() => {
            setActiveTab('discuss')
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
          onOpenFeedback={(t = 'feedback') => {
            setFeedbackType(t)
            setFeedbackKey((k) => k + 1)
            setActiveTab('feedback')
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
          onOpenProgress={() => setActiveTab('progress')}
          onOpenReport={(subtype) => openHazardReport(subtype ?? 'damaged_footpath')}
        />
      )}

      {activeTab === 'explore' && (
        <ExploreView
          key={exploreKey}
          neighbourhood={state.neighbourhood}
          onSelectNeighbourhood={(n) => setState((prev) => ({ ...prev, neighbourhood: n }))}
          places={state.places}
          savedIds={state.savedPlaceIds}
          activeBarriers={activeBarriers}
          initialFeature={exploreFeature}
          onToggleSave={handleToggleSave}
          onOpenPlace={(p) => setOpenPlaceId(p.id)}
          onQuickAudit={() => {
            setAuditInitialPlaceId(null)
            setActiveTab('audit')
          }}
          onOpenReport={() => openHazardReport('damaged_footpath')}
        />
      )}

      {activeTab === 'audit' && (
        <AuditView
          key={auditInitialPlaceId ?? 'audit-default'}
          places={state.places}
          initialPlaceId={auditInitialPlaceId}
          defaultNeighbourhood={state.neighbourhood}
          onClearInitialPlace={() => setAuditInitialPlaceId(null)}
          onSubmitAudit={handleSubmitAudit}
          onViewProgress={() => setActiveTab('progress')}
        />
      )}

      {activeTab === 'feedback' && (
        <FeedbackView
          key={feedbackKey}
          session={session}
          defaultNeighbourhood={state.neighbourhood}
          initialType={feedbackType}
          bookmarkedIds={bookmarkedReportIds}
          onToggleBookmark={(id, label) => void handleToggleReportBookmark(id, label)}
          onNotify={showToast}
          onTrackCode={openTracker}
        />
      )}

      {activeTab === 'community' && (
        <CommunityView
          key={reportsKey}
          updates={state.updates}
          localAudits={state.audits}
          neighbourhood={state.neighbourhood}
          session={session}
          currentUserId={session?.userId ?? null}
          bookmarkedIds={bookmarkedReportIds}
          onToggleBookmark={(id, label) => void handleToggleReportBookmark(id, label)}
          initialLayout={reportsLayout}
          onOpenReport={() => openHazardReport('damaged_footpath')}
          onOpenFeedback={() => {
            setFeedbackType('feedback')
            setFeedbackKey((k) => k + 1)
            setActiveTab('feedback')
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
          onOpenPlaceById={(id) => {
            if (state.places.some((p) => p.id === id)) setOpenPlaceId(id)
          }}
          onTrackCode={openTracker}
          onNotify={showToast}
        />
      )}

      {activeTab === 'discuss' && (
        <DiscussionsView
          session={session}
          defaultNeighbourhood={state.neighbourhood}
          onNotify={showToast}
        />
      )}

      {activeTab === 'progress' && (
        <ProgressView
          state={state}
          session={session}
          bookmarkedReportIds={bookmarkedReportIds}
          onToggleReportBookmark={(id, label) => void handleToggleReportBookmark(id, label)}
          onUpdateSettings={handleUpdateSettings}
          onOpenPlace={(p) => setOpenPlaceId(p.id)}
          onToggleSave={handleToggleSave}
          onDeleteAudit={handleDeleteAudit}
          onResetDemoData={handleResetDemoData}
          onStartAudit={() => {
            setAuditInitialPlaceId(null)
            setActiveTab('audit')
          }}
          onOpenAuth={handleOpenAuth}
          onSignOut={handleSignOut}
          onTrackCode={openTracker}
        />
      )}

      {activeTab === 'profile' && (
        <ProfileView
          session={session}
          onOpenAuth={handleOpenAuth}
          onSessionUpdated={(updated) => {
            setSession(updated)
            setState((prev) => ({
              ...prev,
              neighbourhood: updated.neighbourhood || prev.neighbourhood,
            }))
          }}
          onTrackCode={openTracker}
          onOpenReport={() => openHazardReport('damaged_footpath')}
          onNotify={showToast}
        />
      )}

      <PlaceDetailModal
        place={openPlace}
        isSaved={openPlace ? state.savedPlaceIds.includes(openPlace.id) : false}
        isVerifiedByMe={openPlace ? state.verifiedPlaceIds.includes(openPlace.id) : false}
        onClose={() => setOpenPlaceId(null)}
        onToggleSave={handleToggleSave}
        onVerify={handleVerifyPlace}
        onStartAudit={handleStartAuditForPlace}
      />

      {reportOpen && (
        <ReportBarrierModal
          key={reportKey}
          open={reportOpen}
          session={session}
          defaultNeighbourhood={state.neighbourhood}
          initialSubtype={reportSubtype}
          onClose={() => setReportOpen(false)}
          onSubmitted={handleHazardSubmitted}
          onTrackCode={openTracker}
        />
      )}

      {trackerOpen && (
        <ReportTrackerModal
          key={trackerKey}
          open={trackerOpen}
          initialCode={trackerCode}
          session={session}
          bookmarkedIds={bookmarkedReportIds}
          onToggleBookmark={(id, label) => void handleToggleReportBookmark(id, label)}
          onClose={() => setTrackerOpen(false)}
          onNotify={showToast}
        />
      )}

      <NotificationsDrawer
        open={notificationsOpen}
        notifications={notifications}
        loading={notifLoading}
        onClose={() => setNotificationsOpen(false)}
        onRefresh={() => void loadNotifications(false)}
        onOpenReport={handleOpenNotification}
        onMarkAllRead={handleMarkAllRead}
        onDismiss={handleDismissNotification}
      />

      <AccessibilityDrawer
        open={a11yOpen}
        settings={state.settings}
        onClose={() => setA11yOpen(false)}
        onUpdate={handleUpdateSettings}
      />

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </NavShell>
  )
}

export default App
