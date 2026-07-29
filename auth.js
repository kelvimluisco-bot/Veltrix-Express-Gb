const express = require('express');
const repo = require('../lib/repo');
const { hashPassword, checkPassword, signToken } = require('../lib/auth');

const router = express.Router();

router.post('/register', async (req, res) => {
  const { name, email, password, phone, role } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Nome, e-mail e senha são obrigatórios.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'A senha deve ter pelo menos 6 caracteres.' });
  }
  const finalRole = role === 'entregador' ? 'entregador' : 'cliente';
  const emailLower = email.trim().toLowerCase();

  try {
    const existing = await repo.findUserByEmail(emailLower);
    if (existing) return res.status(409).json({ error: 'Já existe uma conta com este e-mail.' });

    const user = await repo.createUser({
      name: name.trim(),
      email: emailLower,
      phone: phone ? phone.trim() : null,
      passwordHash: hashPassword(password),
      role: finalRole,
    });
    const token = signToken({ id: user.id, role: user.role, name: user.name, email: user.email });
    res.status(201).json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  } catch (err) {
    console.error('[auth/register]', err);
    res.status(500).json({ error: 'Erro ao criar conta. Verifique a conexão com o Supabase.' });
  }
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'E-mail e senha são obrigatórios.' });

  try {
    const user = await repo.findUserByEmail(email.trim().toLowerCase());
    if (!user || !checkPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
    }
    const token = signToken({ id: user.id, role: user.role, name: user.name, email: user.email });
    res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  } catch (err) {
    console.error('[auth/login]', err);
    res.status(500).json({ error: 'Erro ao autenticar. Verifique a conexão com o Supabase.' });
  }
});

module.exports = router;
