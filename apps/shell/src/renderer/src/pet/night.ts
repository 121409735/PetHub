export interface NightWindow {
  startHour: number
  endHour: number
}

export const DEFAULT_NIGHT_WINDOW: NightWindow = { startHour: 23, endHour: 6 }

export function isNightTime(date: Date, window: NightWindow = DEFAULT_NIGHT_WINDOW): boolean {
  const { startHour, endHour } = window
  if (startHour === endHour) return false
  const hour = date.getHours()
  if (startHour > endHour) return hour >= startHour || hour < endHour
  return hour >= startHour && hour < endHour
}
