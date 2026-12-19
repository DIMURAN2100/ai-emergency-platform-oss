import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const dbPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'prisma', 'dev.db')
const db = new DatabaseSync(dbPath)

const cols = db.prepare(`PRAGMA table_info(Intel)`).all()
const hasMaterialLinks = cols.some((c) => c.name === 'materialLinks')
if (!hasMaterialLinks) {
  console.error('column materialLinks missing — run prisma db push first')
  process.exit(1)
}

const rows = db
  .prepare(`SELECT id, sourceUrl, materialLinks, length(content) AS contentLen FROM Intel`)
  .all()

let fixed = 0
const update = db.prepare(`UPDATE Intel SET materialLinks = ? WHERE id = ?`)

for (const r of rows) {
  const raw = r.materialLinks
  let ok = false
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw)
      ok = Array.isArray(parsed) && parsed.length > 0
    } catch {
      ok = false
    }
  }
  if (!ok && r.sourceUrl) {
    update.run(JSON.stringify([r.sourceUrl]), r.id)
    fixed++
  }
}

const emptyContent = rows.filter((r) => !r.contentLen).length
console.log(
  JSON.stringify(
    {
      total: rows.length,
      fixedMaterialLinks: fixed,
      emptyContent,
      sample: rows.slice(0, 3).map((r) => ({
        id: r.id,
        materialLinks: r.materialLinks,
        contentLen: r.contentLen,
      })),
    },
    null,
    2,
  ),
)

db.close()
