const { createClient } = require('@supabase/supabase-js');

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.warn(
    '[supabase] SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configurados. ' +
    'Configure o arquivo .env (veja .env.example) antes de usar o sistema.'
  );
}

// Este cliente usa a SERVICE ROLE KEY — tem acesso total ao banco e ignora
// RLS. Por isso ele só pode ser usado no backend (aqui). NUNCA exponha a
// service role key ao navegador; o frontend usa apenas a ANON KEY (pública).
const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false },
});

module.exports = supabase;
