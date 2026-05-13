const express = require('express')
const router = express.Router()
const fetch = require('node-fetch')
const db = require('../db')

const COOLDOWN_MS = (parseInt(process.env.COOLDOWN_MINUTES) || 60) * 60 * 1000
const CLAIM_AMOUNT = parseInt(process.env.CLAIM_AMOUNT_SUN) || 100000
const CURRENCY = process.env.FAUCET_CURRENCY || 'TRX'
const FAUCETPAY_API = 'https://faucetpay.io/api/v1/send'

// Valida endereço TRX (começa com T, 34 caracteres)
function validarEnderecoTRX(address) {
  return /^T[a-zA-Z0-9]{33}$/.test(address)
}

// Verifica hCaptcha com a API deles
async function verificarCaptcha(token) {
  const secret = process.env.HCAPTCHA_SECRET

  // Em desenvolvimento sem chave, libera tudo
  if (!secret || secret === 'sua_chave_secreta_hcaptcha') {
    console.warn('[DEV] hCaptcha desativado — configure HCAPTCHA_SECRET no .env')
    return true
  }

  const resp = await fetch('https://hcaptcha.com/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `secret=${secret}&response=${token}`
  })
  const data = await resp.json()
  return data.success === true
}

// Envia o pagamento via API da FaucetPay
async function enviarPagamento(address, amount) {
  const resp = await fetch(FAUCETPAY_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key:  process.env.FAUCETPAY_API_KEY,
      amount:   amount,
      to:       address,
      currency: CURRENCY
    })
  })
  return resp.json()
}

// POST /claim
router.post('/', async (req, res) => {
  const { address, captchaToken } = req.body

  // Pega o IP real mesmo atrás de proxy/nginx
  const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.ip

  // --- Validações básicas ---
  if (!address || !captchaToken) {
    return res.status(400).json({ success: false, message: 'Endereço e captcha são obrigatórios.' })
  }

  if (!validarEnderecoTRX(address)) {
    return res.status(400).json({ success: false, message: 'Endereço TRX inválido.' })
  }

  // --- Verifica captcha ---
  const captchaOk = await verificarCaptcha(captchaToken)
  if (!captchaOk) {
    return res.status(400).json({ success: false, message: 'Captcha inválido. Tente novamente.' })
  }

  // --- Verifica cooldown por endereço ---
  const agora = Date.now()
  const limiteTemp = agora - COOLDOWN_MS

  const ultimoClaimAddress = db.prepare(
    'SELECT claimed_at FROM claims WHERE address = ? ORDER BY claimed_at DESC LIMIT 1'
  ).get(address)

  if (ultimoClaimAddress && ultimoClaimAddress.claimed_at > limiteTemp) {
    const proximoEm = ultimoClaimAddress.claimed_at + COOLDOWN_MS
    const minutosRestantes = Math.ceil((proximoEm - agora) / 60000)
    return res.status(429).json({
      success: false,
      message: `Endereço em cooldown. Tente novamente em ${minutosRestantes} minuto(s).`,
      next_claim_at: proximoEm
    })
  }

  // --- Verifica cooldown por IP ---
  const ultimoClaimIP = db.prepare(
    'SELECT claimed_at FROM claims WHERE ip = ? ORDER BY claimed_at DESC LIMIT 1'
  ).get(ip)

  if (ultimoClaimIP && ultimoClaimIP.claimed_at > limiteTemp) {
    const proximoEm = ultimoClaimIP.claimed_at + COOLDOWN_MS
    const minutosRestantes = Math.ceil((proximoEm - agora) / 60000)
    return res.status(429).json({
      success: false,
      message: `IP em cooldown. Tente novamente em ${minutosRestantes} minuto(s).`,
      next_claim_at: proximoEm
    })
  }

  // --- Envia o pagamento via FaucetPay ---
  let pagamento
  try {
    pagamento = await enviarPagamento(address, CLAIM_AMOUNT)
  } catch (err) {
    console.error('[ERRO] Falha ao contatar FaucetPay:', err)
    return res.status(502).json({ success: false, message: 'Erro ao processar pagamento. Tente novamente.' })
  }

  if (pagamento.status !== 1) {
    console.error('[ERRO] FaucetPay retornou erro:', pagamento)
    return res.status(502).json({ success: false, message: 'Pagamento recusado pela FaucetPay.' })
  }

  // --- Registra o claim no banco ---
  db.prepare(
    'INSERT INTO claims (address, ip, claimed_at, amount_sun, tx_hash) VALUES (?, ?, ?, ?, ?)'
  ).run(address, ip, agora, CLAIM_AMOUNT, pagamento.payout_hash || null)

  return res.json({
    success: true,
    message: `Pagamento enviado com sucesso!`,
    amount: CLAIM_AMOUNT,
    currency: CURRENCY,
    tx_hash: pagamento.payout_hash,
    next_claim_at: agora + COOLDOWN_MS
  })
})

module.exports = router
