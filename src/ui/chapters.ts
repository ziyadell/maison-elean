/** The six chapters. `from` and `to` are positions on the score, `vh` the length of road. */
export interface Chapter { id: string; name: string; from: number; to: number; vh: number; rest: number; hold: number; still: string }

export const chapters: Chapter[] = [
  { id: 'flacon', name: 'The flacon', from: 0, to: 0.55, vh: 150, rest: 0, hold: 0, still: 'flacon' },
  { id: 'object', name: 'The object', from: 0.55, to: 1.52, vh: 230, rest: 0.34, hold: 1.05, still: 'object' },
  { id: 'nature', name: 'Nature', from: 1.52, to: 2.82, vh: 300, rest: 0.49, hold: 2.45, still: 'nature' },
  { id: 'silk', name: 'Silk and gold', from: 2.82, to: 4.1, vh: 340, rest: 0.30, hold: 3.18, still: 'silk' },
  { id: 'scent', name: 'The invisible', from: 4.1, to: 5.0, vh: 250, rest: 0.42, hold: 4.62, still: 'scent' },
  { id: 'signature', name: 'The signature', from: 5.0, to: 6.2, vh: 260, rest: 0.94, hold: 6.0, still: 'signature' },
]
export const byId = (id: string) => chapters.find((c) => c.id === id)
