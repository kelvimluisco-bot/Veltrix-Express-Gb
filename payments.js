const express = require('express');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const repo = require('../lib/repo');
const { requireAuth, requireRole } = require('../lib/auth');
const orangeMoney = require('../lib/orangeMoney');
const { uploadProof } = require('../lib/upload');
const { notifyPaymentConfirmed } = require('../lib/notifications');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });
const router = express.Router();

// Cliente inicia o pagamento de uma entrega via Orange Money.
router.post('/:deliveryId/orange-money/start', requireAuth, requireRole('cliente'), async (req, res) => {
  try {
    const delivery = await repo.getDelivery(req.params.deliveryId);
    if (!delivery) return res.status(404).json({ error: 'Entrega não encontrada.' });
    if (delivery.client_id !== req.user.id) return res.status(403).json({ error: 'Sem permissão.' });
    if (delivery.payment_status === 'pago') return res.status(409).json({ error: 'Esta entrega já está paga.' });

    const orderId = `veltrix-${delivery.id.slice(0, 8)}-${Date.now()}`;
    const providerResponse = await orangeMoney.createPaymentRequest({
      orderId,
      amount: delivery.price_amount,
      currency: delivery.price_currency,
      reference: `Entrega ${delivery.origin_address} → ${delivery.destination_address}`,
    });

    const payment = await repo.createPayment({
      delivery_id: delivery.id,
      provider: 'orange_money',
      order_id: orderId,
      pay_token: providerResponse.pay_token || null,
      amount: delivery.price_amount,
      currency: delivery.price_currency,
      status: 'iniciado',
      raw_provider_response: providerResponse,
    });

    res.status(201).json({ payment, payment_url: providerResponse.payment_url });
  } catch (err) {
    console.error('[payments/orange/start]', err);
    res.status(502).json({ error: `Não foi possível iniciar o pagamento com a Orange Money: ${err.message}` });
  }
});

// Webhook público chamado pela Orange Money para confirmar o pagamento.
// Configure esta URL como ORANGE_MONEY_NOTIF_URL no seu ambiente.
// Sem autenticação de usuário (é a Orange Money quem chama), mas valide a
// origem/assinatura conforme a documentação do seu contrato de merchant.
router.post('/orange-money/webhook', express.json(), async (req, res) => {
  try {
    const { order_id, status } = req.body || {};
    if (!order_id) return res.status(400).json({ error: 'order_id ausente.' });

    const payment = await repo.getPaymentByOrderId(order_id);
    if (!payment) return res.status(404).json({ error: 'Pagamento não encontrado.' });

    const isSuccess = ['SUCCESS', 'SUCCESSFUL', 'success'].includes(status);
    const updated = await repo.updatePayment(payment.id, {
      status: isSuccess ? 'sucesso' : 'falhou',
      raw_provider_response: req.body,
    });

    if (isSuccess) {
      const delivery = await repo.updateDelivery(payment.delivery_id, { payment_status: 'pago' });
      const client = await repo.findUserById(delivery.client_id);
      if (client) notifyPaymentConfirmed(delivery, client).catch(e => console.error('[notify payment]', e));
    }

    res.json({ ok: true, payment: updated });
  } catch (err) {
    console.error('[payments/orange/webhook]', err);
    res.status(500).json({ error: 'Erro ao processar webhook.' });
  }
});

// Cliente consulta o status do pagamento de uma entrega.
router.get('/:deliveryId', requireAuth, async (req, res) => {
  try {
    const delivery = await repo.getDelivery(req.params.deliveryId);
    if (!delivery) return res.status(404).json({ error: 'Entrega não encontrada.' });
    const allowed = req.user.role === 'admin' || delivery.client_id === req.user.id;
    if (!allowed) return res.status(403).json({ error: 'Sem permissão.' });
    const payment = await repo.getPaymentByDelivery(delivery.id);
    res.json(payment || null);
  } catch (err) {
    console.error('[payments/get]', err);
    res.status(500).json({ error: 'Erro ao buscar pagamento.' });
  }
});

// Upload de comprovante (ex: capture de tela do Orange Money, transferência
// manual, etc). Fica pendente até o admin confirmar em /admin/payments/:id/confirm.
router.post('/:deliveryId/proof', requireAuth, requireRole('cliente'), upload.single('proof'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Envie um arquivo de comprovante.' });
    const delivery = await repo.getDelivery(req.params.deliveryId);
    if (!delivery) return res.status(404).json({ error: 'Entrega não encontrada.' });
    if (delivery.client_id !== req.user.id) return res.status(403).json({ error: 'Sem permissão.' });

    let payment = await repo.getPaymentByDelivery(delivery.id);
    if (!payment) {
      payment = await repo.createPayment({
        delivery_id: delivery.id,
        provider: 'manual',
        order_id: `manual-${uuidv4()}`,
        amount: delivery.price_amount,
        currency: delivery.price_currency,
        status: 'iniciado',
      });
    }

    const path = await uploadProof(payment.id, req.file.buffer, req.file.originalname, req.file.mimetype);
    const updated = await repo.updatePayment(payment.id, { proof_url: path });

    res.status(201).json({ ok: true, payment: updated });
  } catch (err) {
    console.error('[payments/proof]', err);
    res.status(500).json({ error: `Erro ao enviar comprovante: ${err.message}` });
  }
});

module.exports = router;
