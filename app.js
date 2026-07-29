require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth');
const deliveriesRoutes = require('./routes/deliveries');
const adminRoutes = require('./routes/admin');
const paymentsRoutes = require('./routes/payments');

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/auth', authRoutes);
app.use('/api/deliveries', deliveriesRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/payments', paymentsRoutes);

app.get('/api/health', (req, res) => res.json({ ok: true, service: 'veltrix-express' }));

// Handler de erro genérico (evita vazar stack traces em produção)
app.use((err, req, res, next) => {
  console.error('[erro não tratado]', err);
  res.status(500).json({ error: 'Erro interno do servidor.' });
});

module.exports = app;
