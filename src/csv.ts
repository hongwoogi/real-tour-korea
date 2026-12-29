type Cell = string | number

// Keep Korean headers legible in spreadsheet programs. A quoted cell with
// an external place name can still be interpreted as a formula.
function quote(value: Cell) {
  let text = String(value)
  if (typeof value === 'string' && /^\s*[=+@-]/.test(text) && !Number.isFinite(Number(text)))
    text = "'" + text
  return '"' + text.replaceAll('"', '""') + '"'
}

export function saveTable(name: string, rows: Cell[][]) {
  const content = rows.map((row) => row.map(quote).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob(['\ufeff', content + '\r\n'], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
