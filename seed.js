// Cria (ou atualiza a senha de) o usuário administrador no Supabase.
// Uso: node lib/seed.js "Nome Admin" admin@empresa.com "senha123"
require('dotenv').config();
const supabase = require('./supabase');
const { hashPassword } = require('./auth');

async function main() {
  const [, , name, email, password] = process.argv;
  const finalName = name || 'Administrador';
  const finalEmail = (email || 'admin@veltrixexpress.com').toLowerCase();
  const finalPassword = password || 'admin123';

  const { data: existing, error: findErr } = await supabase
    .from('users').select('id').eq('email', finalEmail).maybeSingle();
  if (findErr) { console.error('Erro ao consultar Supabase:', findErr.message); process.exit(1); }

  const passwordHash = hashPassword(finalPassword);

  if (existing) {
    const { error } = await supabase.from('users')
      .update({ password_hash: passwordHash, role: 'admin', name: finalName })
      .eq('id', existing.id);
    if (error) { console.error('Erro ao atualizar admin:', error.message); process.exit(1); }
    console.log(`Usuário admin atualizado: ${finalEmail} / senha: ${finalPassword}`);
  } else {
    const { error } = await supabase.from('users')
      .insert({ name: finalName, email: finalEmail, password_hash: passwordHash, role: 'admin' });
    if (error) { console.error('Erro ao criar admin:', error.message); process.exit(1); }
    console.log(`Usuário admin criado: ${finalEmail} / senha: ${finalPassword}`);
  }
  process.exit(0);
}

main();
