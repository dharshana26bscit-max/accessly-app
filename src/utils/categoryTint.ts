import type { PlaceCategory } from '../types'

export function categoryTint(category: PlaceCategory): string {
  switch (category) {
    case 'Library':
      return 'bg-[#e6f0ff] text-[#1d4ed8] dark:bg-[#172b4d] dark:text-[#7db3ff]'
    case 'Park':
      return 'bg-[#e1f6e8] text-[#15803d] dark:bg-[#13321f] dark:text-[#6ee79c]'
    case 'Cafe':
      return 'bg-[#fef2dc] text-[#b45309] dark:bg-[#3a2810] dark:text-[#fbbf24]'
    case 'Transit':
      return 'bg-[#e4f3f2] text-[#0f6e66] dark:bg-[#113734] dark:text-[#5ad4c8]'
    case 'Grocery':
      return 'bg-[#eef6dc] text-[#4d7c0f] dark:bg-[#233311] dark:text-[#a3e635]'
    case 'Clinic':
      return 'bg-[#fee7eb] text-[#be123c] dark:bg-[#3b1521] dark:text-[#fb7185]'
    case 'Community':
      return 'bg-[#f0e9ff] text-[#6d28d9] dark:bg-[#271847] dark:text-[#b794f6]'
  }
}
