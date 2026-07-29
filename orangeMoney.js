// Integração com a Orange Money Web Payment API.
//
// ATENÇÃO — leia antes de usar em produção:
// 1) A Orange Money exige um contrato de merchant ativo com a Orange no
//    país onde você opera (os endpoints e o formato variam por país/região).
// 2) O fluxo abaixo segue o padrão documentado pela Orange Developer
//    (https://developer.orange.com/apis/om-webpay) no momento do
//    treinamento deste modelo: obter access_token via OAuth2
//    client_credentials, depois criar o pagamento via /webpayment.
//    CONFIRME os endpoints exatos, nomes de campos e a região correta no
//    portal Orange Developer da sua conta antes de operar de verdade — a
//    API pode ter mudado, e eu não pude testá-la aqui (sem acesso à rede).
// 3) Não foi possível validar esta integração nesta sessão.

const ORANGE_BASE = process.env.ORANGE_MONEY_API_BASE || 'https://api.orange.com';
const OM_REGION = process.env.ORANGE_MONEY_REGION || 'cm'; // ex: cm, ci, sn, ml... ajuste ao seu país
const CLIENT_ID = process.env.ORANGE_MONEY_CLIENT_ID;
const CLIENT_SECRET = process.env.ORANGE_MONEY_CLIENT_SECRET;
const MERCHANT_KEY = process.env.ORANGE_MONEY_MERCHANT_KEY;
const RETURN_URL = process.env.ORANGE_MONEY_RETURN_URL;
const CANCEL_URL = process.env.ORANGE_MONEY_CANCEL_URL;
const NOTIF_URL = process.env.ORANGE_MONEY_NOTIF_URL;

class OrangeMoneyError extends Error {}

async function getAccessToken() {
  if (!CLIENT_ID || !CLIENT_SECRET) {
    throw new OrangeMoneyError('ORANGE_MONEY_CLIENT_ID/SECRET não configurados.');
  }
  const basic = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64');
  const res = await fetch(`${ORANGE_BASE}/oauth/v3/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new OrangeMoneyError(`Falha ao autenticar com Orange Money (HTTP ${res.status}).`);
  const data = await res.json();
  return data.access_token;
}

// Cria um pagamento e retorna a URL para redirecionar o cliente.
async function createPaymentRequest({ orderId, amount, currency, reference }) {
  if (!MERCHANT_KEY) throw new OrangeMoneyError('ORANGE_MONEY_MERCHANT_KEY não configurada.');
  const token = await getAccessToken();

  const res = await fetch(`${ORANGE_BASE}/orange-money-webpay/${OM_REGION}/v1/webpayment`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      merchant_key: MERCHANT_KEY,
      currency: currency || 'XAF',
      order_id: orderId,
      amount,
      return_url: RETURN_URL,
      cancel_url: CANCEL_URL,
      notif_url: NOTIF_URL,
      lang: 'fr',
      reference: reference || 'Pagamento Veltrix Express',
    }),
  });
  if (!res.ok) throw new OrangeMoneyError(`Falha ao criar pagamento (HTTP ${res.status}).`);
  const data = await res.json();
  // Resposta esperada: { payment_url, pay_token, notif_token }
  return data;
}

// Consulta o status de uma transação (usado como reforço ao webhook).
async function getTransactionStatus({ orderId, amount, payToken }) {
  const token = await getAccessToken();
  const res = await fetch(`${ORANGE_BASE}/orange-money-webpay/${OM_REGION}/v1/transactionstatus`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ order_id: orderId, amount, pay_token: payToken }),
  });
  if (!res.ok) throw new OrangeMoneyError(`Falha ao consultar status (HTTP ${res.status}).`);
  return res.json();
}

module.exports = { createPaymentRequest, getTransactionStatus, OrangeMoneyError };
