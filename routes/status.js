const express = require('express')
const router = express.Router()
const db = require('../db')

const COOLDOWN_MS = (parseInt(process.env.COOLDOWN_MINUTES) || 60) * 60 * 1000

// GET /status/:address
// Retorna se o endereço pode fazer claim e quando foi o último
router.get('/:address', (req, res) => {
  const { address } = req.params

  const ultimoClaim = db.prepare(
    'SELECT claimed_at, amount_sun, tx_hash FROM claims WHERE address = ? ORDER BY claimed_at DESC LIMIT 1'
  ).get(address)

  if (!ultimoClaim) {
    return res.json({ can_claim: true, last_claim: null, next_claim_at: null })
  }

  const agora = Date.now()
  const proximoEm = ultimoClaim.claimed_at + COOLDOWN_MS
  const podeClaimar = agora >= proximoEm

  return res.json({
    can_claim: podeClaimar,
    last_claim: ultimoClaim.claimed_at,
    next_claim_at: proximoEm,
    last_tx: ultimoClaim.tx_hash
  })
})

module.exports = router
