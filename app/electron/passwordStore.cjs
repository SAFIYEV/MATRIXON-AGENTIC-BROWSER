const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const CryptoJS = require('crypto-js')

const PBKDF2_ITERS = 80000
const SALT_KEY = 'vault_salt'
const VERIFIER_KEY = 'vault_verifier'

/** Async PBKDF2 via Node.js native crypto (non-blocking). */
function deriveKey(masterPassword, salt) {
  return new Promise((resolve, reject) => {
    crypto.pbkdf2(masterPassword, salt, PBKDF2_ITERS, 32, 'sha256', (err, key) => {
      if (err) reject(err)
      else resolve(CryptoJS.lib.WordArray.create(key))
    })
  })
}

function normalizeHost(url) {
  try {
    const u = new URL(url)
    return u.host.toLowerCase().replace(/^www\./, '')
  } catch {
    return String(url)
      .replace(/^https?:\/\//i, '')
      .split('/')[0]
      .toLowerCase()
      .replace(/^www\./, '')
  }
}

function hostsMatch(storedHost, pageUrl) {
  const a = String(storedHost).toLowerCase().replace(/^www\./, '')
  const b = normalizeHost(pageUrl)
  if (a === b) return true
  if (b.endsWith('.' + a)) return true
  return false
}

class PasswordStore {
  /**
   * @param {import('sql.js').Database} db
   * @param {string} dbFilePath
   */
  constructor(db, dbFilePath) {
    this.db = db
    this.dbFilePath = dbFilePath
    /** @type {CryptoJS.lib.WordArray | null} */
    this._aesKey = null
  }

  static open(SQL, dbFilePath) {
    let db
    if (fs.existsSync(dbFilePath)) {
      const buf = fs.readFileSync(dbFilePath)
      db = new SQL.Database(buf)
    } else {
      db = new SQL.Database()
    }
    const store = new PasswordStore(db, dbFilePath)
    store.migrate()
    return store
  }

  persist() {
    const dir = path.dirname(this.dbFilePath)
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    const data = this.db.export()
    fs.writeFileSync(this.dbFilePath, Buffer.from(data))
  }

  migrate() {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `)
    this.db.run(`
      CREATE TABLE IF NOT EXISTS credentials (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        origin TEXT NOT NULL,
        username TEXT NOT NULL,
        password_enc TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
    `)
    this.persist()
  }

  vaultStatus() {
    const stmt = this.db.prepare(`SELECT value FROM meta WHERE key = ?`)
    stmt.bind([VERIFIER_KEY])
    const exists = stmt.step()
    stmt.free()
    return { exists }
  }

  async setupVault(masterPassword) {
    if (!masterPassword || masterPassword.length < 6) {
      throw new Error('Мастер-пароль не короче 6 символов')
    }
    const salt = CryptoJS.lib.WordArray.random(128 / 8)
    const key = await deriveKey(masterPassword, salt.toString(CryptoJS.enc.Hex))
    const verifier = CryptoJS.AES.encrypt('liquid-vault-ok', key).toString()
    this.db.run(`INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)`, [
      SALT_KEY,
      salt.toString(CryptoJS.enc.Hex),
    ])
    this.db.run(`INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)`, [VERIFIER_KEY, verifier])
    this._aesKey = key
    this.persist()
    return { ok: true }
  }

  async unlock(masterPassword) {
    const s1 = this.db.prepare(`SELECT value FROM meta WHERE key = ?`)
    s1.bind([SALT_KEY])
    if (!s1.step()) {
      s1.free()
      return { ok: false, reason: 'no_vault' }
    }
    const saltHex = s1.getAsObject().value
    s1.free()

    const s2 = this.db.prepare(`SELECT value FROM meta WHERE key = ?`)
    s2.bind([VERIFIER_KEY])
    if (!s2.step()) {
      s2.free()
      return { ok: false, reason: 'no_vault' }
    }
    const verifier = s2.getAsObject().value
    s2.free()

    if (!saltHex || !verifier) return { ok: false, reason: 'no_vault' }
    const key = await deriveKey(masterPassword, saltHex)
    const plain = CryptoJS.AES.decrypt(verifier, key).toString(CryptoJS.enc.Utf8)
    if (plain !== 'liquid-vault-ok') return { ok: false, reason: 'bad_password' }
    this._aesKey = key
    return { ok: true }
  }

  lock() {
    this._aesKey = null
  }

  isUnlocked() {
    return this._aesKey != null
  }

  _requireKey() {
    if (!this._aesKey) throw new Error('vault_locked')
  }

  encryptPassword(plain) {
    this._requireKey()
    return CryptoJS.AES.encrypt(plain, this._aesKey).toString()
  }

  decryptPassword(enc) {
    this._requireKey()
    return CryptoJS.AES.decrypt(enc, this._aesKey).toString(CryptoJS.enc.Utf8)
  }

  listCredentials() {
    const stmt = this.db.prepare(
      `SELECT id, origin, username, created_at FROM credentials ORDER BY origin, username`,
    )
    const rows = []
    while (stmt.step()) {
      rows.push(stmt.getAsObject())
    }
    stmt.free()
    return rows
  }

  addCredential(origin, username, passwordPlain) {
    this._requireKey()
    const raw = String(origin).trim()
    const norm = raw.includes('://') ? normalizeHost(raw) : normalizeHost(`https://${raw}`)
    const enc = this.encryptPassword(passwordPlain)
    const now = Date.now()
    this.db.run(
      `INSERT INTO credentials (origin, username, password_enc, created_at) VALUES (?, ?, ?, ?)`,
      [norm, username, enc, now],
    )
    const id = Number(this.db.exec(`SELECT last_insert_rowid() as id`)[0].values[0][0])
    this.persist()
    return id
  }

  deleteCredential(id) {
    this.db.run(`DELETE FROM credentials WHERE id = ?`, [id])
    this.persist()
  }

  findForOrigin(pageUrl) {
    this._requireKey()
    const norm = normalizeHost(pageUrl)
    const parts = norm.split('.').filter(Boolean)
    const wheres = []
    const params = []
    for (let i = 0; i < parts.length; i++) {
      const suffix = parts.slice(i).join('.')
      wheres.push(`origin = ?`)
      params.push(suffix)
    }
    if (wheres.length === 0) return null
    const stmt = this.db.prepare(
      `SELECT id, origin, username, password_enc FROM credentials WHERE ${wheres.join(' OR ')} LIMIT 1`,
    )
    try {
      stmt.bind(params)
      if (stmt.step()) {
        const row = stmt.getAsObject()
        return {
          id: row.id,
          origin: row.origin,
          username: row.username,
          password: this.decryptPassword(row.password_enc),
        }
      }
    } finally {
      stmt.free()
    }
    return null
  }
}

module.exports = { PasswordStore, normalizeHost }
