// Upload de comprovantes de pagamento para o Supabase Storage.
// Bucket esperado: "comprovantes" (privado — crie manualmente no painel
// Supabase em Storage > New bucket, marcado como privado).
const supabase = require('./supabase');

const BUCKET = process.env.SUPABASE_PROOFS_BUCKET || 'comprovantes';

async function uploadProof(paymentId, fileBuffer, originalName, mimeType) {
  const ext = (originalName.split('.').pop() || 'bin').toLowerCase();
  const path = `${paymentId}/${Date.now()}.${ext}`;

  const { error } = await supabase.storage.from(BUCKET).upload(path, fileBuffer, {
    contentType: mimeType,
    upsert: false,
  });
  if (error) throw new Error(`Falha ao enviar comprovante: ${error.message}`);

  return path; // guardamos o path; URL assinada é gerada sob demanda
}

// Gera uma URL assinada temporária (o bucket é privado) para o admin visualizar.
async function getSignedProofUrl(path, expiresInSeconds = 3600) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, expiresInSeconds);
  if (error) throw new Error(`Falha ao gerar link do comprovante: ${error.message}`);
  return data.signedUrl;
}

module.exports = { uploadProof, getSignedProofUrl, BUCKET };
