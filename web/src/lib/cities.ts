// Cities a watch can be for, and the nearby cities it can include.
// Keep in step with tracker/cities.py, which also knows each site's page names.

export const CITIES: Record<string, { nearby: string[] }> = {
  Bangalore: { nearby: [] },
  Ranchi: { nearby: ['Jamshedpur', 'Bokaro', 'Dhanbad'] },
  Jamshedpur: { nearby: ['Ranchi'] },
  Bokaro: { nearby: ['Ranchi', 'Dhanbad'] },
  Dhanbad: { nearby: ['Bokaro'] },
}

export const nearbyOf = (city: string): string[] => CITIES[city]?.nearby ?? []

/** The city a watch is for, plus its nearby cities when it includes them. */
export function watchCities(w: { city: string; includeNearby: boolean }): string[] {
  return [w.city, ...(w.includeNearby ? nearbyOf(w.city) : [])]
}
