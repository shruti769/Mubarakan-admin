import { isoDay } from './core'

// CSV downloads for the lists' Export actions.

const cell = (v) => {
  const t = v == null ? '' : String(v)
  return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t
}

/** Hands a file to the browser's downloads. */
export function saveFile(blob, name) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Downloads `rows` (arrays of values, in `head` order) as mubarakan-<what>-<today>.csv. */
export function downloadCsv(what, head, rows) {
  const text = [head, ...rows].map((r) => r.map(cell).join(',')).join('\n')
  saveFile(new Blob([text], { type: 'text/csv;charset=utf-8' }), 'mubarakan-' + what + '-' + isoDay(new Date()) + '.csv')
}
