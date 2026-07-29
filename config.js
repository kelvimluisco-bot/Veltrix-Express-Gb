// Configuração pública do Supabase, usada apenas para o Realtime (rastreamento
// ao vivo) direto do navegador. A ANON KEY é segura de expor publicamente —
// ela só permite leitura, conforme as policies de RLS definidas em schema.sql.
// NUNCA coloque aqui a SERVICE ROLE KEY (essa fica só no backend, em .env).
//
// Edite os dois valores abaixo com os dados do seu projeto Supabase
// (Project Settings > API).
window.VELTRIX_CONFIG = {
  SUPABASE_URL: 'https://SEU-PROJETO.supabase.co',
  SUPABASE_ANON_KEY: 'sua-anon-key-publica-aqui',
};
