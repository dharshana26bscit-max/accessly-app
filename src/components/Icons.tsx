import {
  Accessibility,
  Armchair,
  BookOpen,
  Building2,
  Bus,
  Coffee,
  DoorOpen,
  Ear,
  Eye,
  HeartPulse,
  ShoppingBasket,
  Sun,
  Trees,
} from 'lucide-react'
import type { FeatureKey, PlaceCategory } from '../types'

export function FeatureIcon({
  feature,
  className = 'w-4 h-4',
}: {
  feature: FeatureKey
  className?: string
}) {
  switch (feature) {
    case 'stepFree':
      return <Accessibility className={className} aria-hidden="true" />
    case 'wideDoor':
      return <DoorOpen className={className} aria-hidden="true" />
    case 'restroom':
      return <HeartPulse className={className} aria-hidden="true" />
    case 'seating':
      return <Armchair className={className} aria-hidden="true" />
    case 'sensory':
      return <Ear className={className} aria-hidden="true" />
    case 'brailleAudio':
      return <Eye className={className} aria-hidden="true" />
    case 'transit':
      return <Bus className={className} aria-hidden="true" />
    case 'lighting':
      return <Sun className={className} aria-hidden="true" />
  }
}

export function CategoryIcon({
  category,
  className = 'w-5 h-5',
}: {
  category: PlaceCategory
  className?: string
}) {
  switch (category) {
    case 'Cafe':
      return <Coffee className={className} aria-hidden="true" />
    case 'Library':
      return <BookOpen className={className} aria-hidden="true" />
    case 'Park':
      return <Trees className={className} aria-hidden="true" />
    case 'Transit':
      return <Bus className={className} aria-hidden="true" />
    case 'Grocery':
      return <ShoppingBasket className={className} aria-hidden="true" />
    case 'Clinic':
      return <HeartPulse className={className} aria-hidden="true" />
    case 'Community':
      return <Building2 className={className} aria-hidden="true" />
  }
}

