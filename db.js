const Database = require('better-sqlite3')
const path = require('path')

// Abre (ou cria) o banco de dados
const db = new Database(path.join(__dirname, 'faucet.db'))

// Habilita WAL para melhor performance
db.pragma('journal_mode = WAL')

// Cria a tabela de claims se ainda não existir
db.exec(`
  CREATE TABLE IF NOT EXISTS claims (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    address     TEXT NOT NULL,
    ip          TEXT NOT NULL,
    claimed_at  INTEGER NOT NULL,
    amount_sun  INTEGER NOT NULL,
    tx_hash     TEXT
  )
`)

// Cria índices para acelerar as buscas de cooldown
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_address ON claims(address);
  CREATE INDEX IF NOT EXISTS idx_ip      ON claims(ip);
`)

module.exports = db
