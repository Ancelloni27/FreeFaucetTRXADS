require('dotenv').config()
const express = require('express')
const rateLimit = require('express-rate-limit')
const path = require('path')

const claimRouter  = require('./routes/claim')
const statusRouter = require('./routes/status')

const app = express()
const PORT = process.env.PORT || 3000

// Confia no primeiro proxy (necessário para X-Forwarded-For funcionar)
app.set('trust proxy', 1)

// Parse JSON
app.use(express.json())

// Serve arquivos estáticos do frontend
app.use(express.static(path.join(__dirname, 'public')))

// Rate limit global — proteção extra além do cooldown do banco
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // janela de 15 minutos
  max: 20,                   // máximo 20 requisições por IP na janela
  message: { success: false, message: 'Muitas requisições. Aguarde alguns minutos.' }
})
app.use('/claim', limiter)

// Rotas
app.use('/claim', claimRouter)
app.use('/status', statusRouter)

// Fallback — serve o index para qualquer rota não mapeada
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'))
})

app.listen(PORT, () => {
  console.log(`✅ Faucet TRX rodando em http://localhost:${PORT}`)
})
