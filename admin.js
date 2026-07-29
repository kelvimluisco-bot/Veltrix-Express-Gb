const express = require('express');
const repo = require('../lib/repo');
const { requireAuth, requireRole } = require('../lib/auth');
const { notifyDeliveryAssigned } = require('../lib/notifications');
const { getSignedProofUrl } = require('../lib/upload');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));

router.get('/users', async (req, res) => {
  try {
    res.json(await repo.listUsers());
  } catch (err) {
    console.error('[admin/users]', err);
    res.status(500).json({ error: 'Erro ao buscar usuários.' });
  }
});

router.get('/deliveries', async (req, res) => {
  try {
    res.json(await repo.listAllDeliveries());
  } catch (err) {
    console.error('[admin/deliveries]', err);
    res.status(500).json({ error: 'Erro ao buscar entregas.' });
  }
});

router.patch('/deliveries/:id/assign', async (req, res) => {
  const { driverId } = req.body || {};
  try {
    const delivery = await repo.getDelivery(req.params.id);
    if (!delivery) return res.status(404).json({ error: 'Entrega não encontrada.' });
    const driver = await repo.findUserById(driverId);
    if (!driver || driver.role !== 'entregador') return res.status(400).json({ error: 'Entregador inválido.' });

    const updated = await repo.updateDelivery(delivery.id, {
      driver_id: driver.id,
      status: 'atribuida',
    });
    const client = await repo.findUserById(delivery.client_id);
    notifyDeliveryAssigned(updated, client, driver).catch(e => console.error('[notify assign]', e));

    res.json(updated);
  } catch (err) {
    console.error('[admin/assign]', err);
    res.status(500).json({ error: 'Erro ao atribuir entregador.' });
  }
});

router.patch('/deliveries/:id/cancel', async (req, res) => {
  try {
    const delivery = await repo.getDelivery(req.params.id);
    if (!delivery) return res.status(404).json({ error: 'Entrega não encontrada.' });
    const updated = await repo.updateDelivery(delivery.id, { status: 'cancelada' });
    const client = await repo.findUserById(delivery.client_id);
    if (client) notifyDeliveryStatusSafe(updated, client);
    res.json({ ok: true, delivery: updated });
  } catch (err) {
    console.error('[admin/cancel]', err);
    res.status(500).json({ error: 'Erro ao cancelar entrega.' });
  }
});

function notifyDeliveryStatusSafe(delivery, client) {
  const { notifyDeliveryStatus } = require('../lib/notifications');
  notifyDeliveryStatus(delivery, client, 'cancelada').catch(e => console.error('[notify cancel]', e));
}

// Lista pagamentos + gera um link temporário para o comprovante enviado.
router.get('/payments', async (req, res) => {
  try {
    const supabase = require('../lib/supabase');
    const { data, error } = await supabase
      .from('payments')
      .select('*, deliveries(origin_address, destination_address, client_id)')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);

    const withUrls = await Promise.all(data.map(async (p) => ({
      ...p,
      proof_signed_url: p.proof_url ? await getSignedProofUrl(p.proof_url).catch(() => null) : null,
    })));
    res.json(withUrls);
  } catch (err) {
    console.error('[admin/payments]', err);
    res.status(500).json({ error: 'Erro ao buscar pagamentos.' });
  }
});

// Admin confirma manualmente um pagamento (ex: após conferir o comprovante enviado).
router.patch('/payments/:id/confirm', async (req, res) => {
  try {
    const repoPayments = require('../lib/repo');
    const updated = await repoPayments.updatePayment(req.params.id, { status: 'sucesso' });
    await repoPayments.updateDelivery(updated.delivery_id, { payment_status: 'pago' });
    res.json(updated);
  } catch (err) {
    console.error('[admin/payments/confirm]', err);
    res.status(500).json({ error: 'Erro ao confirmar pagamento.' });
  }
});

module.exports = router;
