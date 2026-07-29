// Notificações por WhatsApp e e-mail.
//
// WhatsApp: usa a WhatsApp Cloud API da Meta (developers.facebook.com/docs/whatsapp).
// Requer: uma conta WhatsApp Business, número verificado, token de acesso e
// phone_number_id do Meta for Developers, e templates de mensagem aprovados
// (mensagens fora de uma janela de 24h após o último contato do usuário
// SÓ podem usar "message templates" pré-aprovados pela Meta — não texto livre).
// Não foi possível testar esta integração nesta sessão (sem acesso à rede).
//
// E-mail: SMTP genérico via Nodemailer — funciona com Gmail, SendGrid,
// Mailtrap, Amazon SES, etc, bastando trocar as variáveis de ambiente.

const nodemailer = require('nodemailer');

const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
const WHATSAPP_API_VERSION = process.env.WHATSAPP_API_VERSION || 'v20.0';

let mailTransport = null;
function getMailTransport() {
  if (mailTransport) return mailTransport;
  if (!process.env.SMTP_HOST) return null;
  mailTransport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return mailTransport;
}

// Envia texto livre via WhatsApp. Só funciona dentro da janela de 24h de
// uma conversa iniciada pelo usuário, OU usando um template aprovado — veja
// sendWhatsAppTemplate() para o caso de notificações "a frio".
async function sendWhatsAppText(toPhoneE164, text) {
  if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) {
    console.warn('[whatsapp] Variáveis não configuradas — notificação não enviada:', text);
    return { skipped: true };
  }
  const res = await fetch(`https://graph.facebook.com/${WHATSAPP_API_VERSION}/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: toPhoneE164.replace(/[^\d+]/g, ''),
      type: 'text',
      text: { body: text },
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error('[whatsapp] Falha ao enviar mensagem:', res.status, body);
    return { ok: false, status: res.status };
  }
  return { ok: true };
}

// Envia via template aprovado (necessário para o primeiro contato / fora da
// janela de 24h). Ajuste `templateName` e os parâmetros ao que você criar
// no WhatsApp Manager.
async function sendWhatsAppTemplate(toPhoneE164, templateName, params = []) {
  if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) {
    console.warn('[whatsapp] Variáveis não configuradas — template não enviado:', templateName);
    return { skipped: true };
  }
  const res = await fetch(`https://graph.facebook.com/${WHATSAPP_API_VERSION}/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: toPhoneE164.replace(/[^\d+]/g, ''),
      type: 'template',
      template: {
        name: templateName,
        language: { code: 'pt_MZ' },
        components: params.length ? [{ type: 'body', parameters: params.map(p => ({ type: 'text', text: String(p) })) }] : [],
      },
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error('[whatsapp] Falha ao enviar template:', res.status, body);
    return { ok: false, status: res.status };
  }
  return { ok: true };
}

async function sendEmail(to, subject, html) {
  const transport = getMailTransport();
  if (!transport || !to) {
    console.warn('[email] SMTP não configurado ou destinatário ausente — e-mail não enviado:', subject);
    return { skipped: true };
  }
  try {
    await transport.sendMail({
      from: process.env.EMAIL_FROM || 'Veltrix Express <no-reply@veltrixexpress.com>',
      to, subject, html,
    });
    return { ok: true };
  } catch (err) {
    console.error('[email] Falha ao enviar e-mail:', err.message);
    return { ok: false, error: err.message };
  }
}

// ---------- Eventos de negócio de alto nível ----------
// Centraliza o "o que disparar quando" para as rotas não precisarem se
// preocupar com o conteúdo exato das mensagens.

async function notifyDeliveryAssigned(delivery, client, driver) {
  await Promise.all([
    sendEmail(client.email, 'Sua entrega foi atribuída a um entregador',
      `<p>Olá ${client.name},</p><p>Sua entrega de <b>${delivery.origin_address}</b> para <b>${delivery.destination_address}</b> foi atribuída ao entregador <b>${driver.name}</b>.</p>`),
    client.phone ? sendWhatsAppText(client.phone, `Olá ${client.name}! Sua entrega foi atribuída ao entregador ${driver.name}. Acompanhe no seu painel Veltrix Express.`) : null,
    driver.phone ? sendWhatsAppText(driver.phone, `Olá ${driver.name}! Você recebeu uma nova entrega: ${delivery.origin_address} → ${delivery.destination_address}.`) : null,
  ].filter(Boolean));
}

async function notifyDeliveryStatus(delivery, client, status) {
  const label = { em_rota: 'saiu para entrega', entregue: 'foi entregue', cancelada: 'foi cancelada' }[status] || status;
  await Promise.all([
    sendEmail(client.email, `Atualização da sua entrega — ${label}`,
      `<p>Olá ${client.name},</p><p>Sua entrega de <b>${delivery.origin_address}</b> para <b>${delivery.destination_address}</b> ${label}.</p>`),
    client.phone ? sendWhatsAppText(client.phone, `Atualização: sua entrega ${label}.`) : null,
  ].filter(Boolean));
}

async function notifyPaymentConfirmed(delivery, client) {
  await Promise.all([
    sendEmail(client.email, 'Pagamento confirmado', `<p>Recebemos a confirmação do seu pagamento via Orange Money para a entrega ${delivery.origin_address} → ${delivery.destination_address}.</p>`),
    client.phone ? sendWhatsAppText(client.phone, 'Pagamento confirmado! Sua entrega será processada.') : null,
  ].filter(Boolean));
}

module.exports = {
  sendWhatsAppText, sendWhatsAppTemplate, sendEmail,
  notifyDeliveryAssigned, notifyDeliveryStatus, notifyPaymentConfirmed,
};
