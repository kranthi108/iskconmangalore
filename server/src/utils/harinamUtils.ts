export interface HarinamEntry {
  devoteeName?: string
  name?: string // Alternative field name
  phone: string
  city: string
  rounds: number
  chantedOn: string // YYYY-MM-DD format
}

export interface CumulativeRoundsData {
  devoteeName: string
  phone: string
  totalRounds: number
  daysParticipated: number
  entries: HarinamEntry[]
}

/**
 * Calculate cumulative rounds for each devotee from daily entries
 */
export function calculateCumulativeRounds(entries: HarinamEntry[]): CumulativeRoundsData[] {
  const devoteeMap = new Map<string, CumulativeRoundsData>()

  for (const entry of entries) {
    const key = entry.phone // Using phone as unique identifier
    const devoteeName = entry.devoteeName || entry.name || 'Unknown'
    
    if (!devoteeMap.has(key)) {
      devoteeMap.set(key, {
        devoteeName: devoteeName,
        phone: entry.phone,
        totalRounds: 0,
        daysParticipated: 0,
        entries: []
      })
    }

    const devoteeData = devoteeMap.get(key)!
    devoteeData.totalRounds += entry.rounds
    devoteeData.entries.push(entry)
  }

  // Calculate days participated (unique dates)
  for (const devoteeData of devoteeMap.values()) {
    const uniqueDates = new Set(devoteeData.entries.map(e => e.chantedOn))
    devoteeData.daysParticipated = uniqueDates.size
  }

  return Array.from(devoteeMap.values())
}

/**
 * Format date for certificate
 */
export function formatDateForCertificate(date: Date): string {
  const options: Intl.DateTimeFormatOptions = { 
    year: 'numeric', 
    month: 'long', 
    day: 'numeric' 
  }
  return date.toLocaleDateString('en-IN', options)
}

/**
 * Generate certificate filename
 */
export function generateCertificateFilename(devoteeName: string, totalRounds: number): string {
  const sanitizedName = devoteeName.replace(/[^a-zA-Z0-9]/g, '_')
  return `Harinam_Certificate_${sanitizedName}_${totalRounds}Rounds.pdf`
}
