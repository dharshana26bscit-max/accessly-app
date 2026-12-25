import type { AppState, AuditRating, BadgeDef, FeatureKey } from '../types'
import { AUDIT_CRITERIA } from '../data/seed'

export function calculateAuditScore(ratings: Partial<Record<FeatureKey, AuditRating>>): number {
  let earned = 0
  let totalWeight = 0

  for (const item of AUDIT_CRITERIA) {
    const rating = ratings[item.key]
    if (!rating || rating === 'na') continue
    totalWeight += item.weight
    if (rating === 'yes') earned += item.weight
    else if (rating === 'partial') earned += item.weight * 0.55
  }

  if (totalWeight === 0) return 0
  return Math.round((earned / totalWeight) * 100)
}

export function scoreTone(score: number): {
  label: string
  color: string
  bg: string
  ring: string
} {
  if (score >= 85) {
    return {
      label: 'Highly Accessible',
      color: 'var(--good)',
      bg: 'var(--good-soft)',
      ring: '#15803d',
    }
  }
  if (score >= 65) {
    return {
      label: 'Partially Accessible',
      color: 'var(--warn)',
      bg: 'var(--warn-soft)',
      ring: '#d97706',
    }
  }
  return {
    label: 'Needs Attention',
    color: 'var(--bad)',
    bg: 'var(--bad-soft)',
    ring: '#dc2626',
  }
}

export function computeBadges(state: AppState): BadgeDef[] {
  const auditsCount = state.audits.length
  const reportsCount = state.updates.filter(
    (u) => (u.submittedByMe || u.author === 'You') && u.type === 'barrier',
  ).length
  const verificationsCount =
    state.verifiedPlaceIds.length + state.updates.filter((u) => u.confirmedByMe).length
  const sensoryAudits = state.audits.filter((a) => a.ratings.sensory === 'yes').length
  const savedCount = state.savedPlaceIds.length

  return [
    {
      id: 'first-checkin',
      title: 'First Check-In',
      description: 'Complete your first neighbourhood accessibility audit.',
      goal: 1,
      current: auditsCount,
      icon: 'footprints',
    },
    {
      id: 'guide-3',
      title: 'Local Scout',
      description: 'Complete 3 accessibility check-ins in your community.',
      goal: 3,
      current: auditsCount,
      icon: 'award',
    },
    {
      id: 'barrier-buster',
      title: 'Barrier Spotter',
      description: 'Report a real access barrier to alert neighbours.',
      goal: 1,
      current: reportsCount,
      icon: 'shield',
    },
    {
      id: 'verifier',
      title: 'Trusted Verifier',
      description: 'Confirm 3 places or community updates stay accurate.',
      goal: 3,
      current: verificationsCount,
      icon: 'heart',
    },
    {
      id: 'sensory-ally',
      title: 'Sensory Ally',
      description: 'Identify 2 quiet or sensory-friendly local spots.',
      goal: 2,
      current: sensoryAudits,
      icon: 'sparkles',
    },
    {
      id: 'curator',
      title: 'Route Keeper',
      description: 'Save 3 accessible places to your quick list.',
      goal: 3,
      current: savedCount,
      icon: 'bookmark',
    },
  ]
}

export function computePoints(state: AppState): number {
  const auditPoints = state.audits.reduce((sum, a) => sum + a.pointsEarned, 0)
  const reportPoints =
    state.updates.filter((u) => (u.submittedByMe || u.author === 'You') && u.type === 'barrier')
      .length * 25
  const verifyPoints =
    state.verifiedPlaceIds.length * 10 + state.updates.filter((u) => u.confirmedByMe).length * 5
  return auditPoints + reportPoints + verifyPoints
}

export function getContributorLevel(points: number): {
  title: string
  level: number
  currentFloor: number
  nextGoal: number
  percent: number
} {
  if (points < 100) {
    return {
      title: 'Kind Neighbour',
      level: 1,
      currentFloor: 0,
      nextGoal: 100,
      percent: Math.min(100, Math.round((points / 100) * 100)),
    }
  }
  if (points < 250) {
    return {
      title: 'Neighbourhood Guide',
      level: 2,
      currentFloor: 100,
      nextGoal: 250,
      percent: Math.min(100, Math.round(((points - 100) / 150) * 100)),
    }
  }
  return {
    title: 'Accessibility Champion',
    level: 3,
    currentFloor: 250,
    nextGoal: 500,
    percent: Math.min(100, Math.round(((points - 250) / 250) * 100)),
  }
}
