const express = require('express');
const repo = require('../lib/repo');
const { requireAuth, requireRole } = require('../lib/auth');
const { calculateDeliveryPricing, PricingError } = require('../lib/pricing');
const { notifyDeliveryStatus } = require('../lib/notifications');

const router = express.Router();
router.use(requireAuth);

// Cliente cria uma solicitação de entrega — o preço é calculado
// automaticamente pela distância real de rota (OpenRouteService).
router.post('/', requireRole('cliente'), async (req, res) => {
  const { origin, destination, description } = req.body || {};
  if (!origin || !destination) {
    return res.status(400).json({ error: 'Origem e destino são obrigatórios.' });
  }

  try {
    const pricing = await calculateDeliveryPricing(origin, destination);

    const delivery = await repo.createDelivery({
      client_id: req.user.id,
      origin_address: origin,
      destination_address: destination,
      origin_lat: pricing.origin.lat,
      origin_lng: pricing.origin.lng,
      destination_lat: pricing.destination.lat,
      destination_lng: pricing.destination.lng,
      distance_km: pricing.distanceKm,
      price_amount: pricing.price,
      price_currency: pricing.currency,
      description: description || '',
      status: 'pendente',
      payment_status: 'pendente',
    });
    res.status(201).json(delivery);
  } catch (err) {
    if (err instanceof PricingError) {
      return res.status(422).json({ error: err.message });
    }
    console.error('[deliveries/create]', err);
    res.status(500).json({ error: 'Erro ao criar a entrega. Tente novamente.' });
  }
});

router.get('/mine', requireRole('cliente'), async (req, res) => {
  try {
    res.json(await repo.listDeliveriesByClient(req.user.id));
  } catch (err) {
    console.error('[deliveries/mine]', err);
    res.status(500).json({ error: 'Erro ao buscar suas entregas.' });
  }
});

router.get('/assigned', requireRole('entregador'), async (req, res) => {
  try {
    res.json(await repo.listDeliveriesByDriver(req.user.id));
  } catch (err) {
    console.error('[deliveries/assigned]', err);
    res.status(500).json({ error: 'Erro ao buscar suas entregas atribuídas.' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const delivery = await repo.getDelivery(req.params.id);
    if (!delivery) return res.status(404).json({ error: 'Entrega não encontrada.' });
    const allowed = req.user.role === 'admin' || delivery.client_id === req.user.id || delivery.driver_id === req.user.id;
    if (!allowed) return res.status(403).json({ error: 'Sem permissão para ver esta entrega.' });
    res.json(delivery);
  } catch (err) {
    console.error('[deliveries/get]', err);
    res.status(500).json({ error: 'Erro ao buscar a entrega.' });
  }
});

// Entregador atualiza o status (em_rota / entregue). A notificação por
// e-mail/WhatsApp ao cliente é disparada automaticamente.
router.patch('/:id/status', requireRole('entregador'), async (req, res) => {
  const { status } = req.body || {};
  if (!['em_rota', 'entregue'].includes(status)) {
    return res.status(400).json({ error: 'Status inválido.' });
  }
  try {
    const delivery = await repo.getDelivery(req.params.id);
    if (!delivery) return res.status(404).json({ error: 'Entrega não encontrada.' });
    if (delivery.driver_id !== req.user.id) {
      return res.status(403).json({ error: 'Esta entrega não está atribuída a você.' });
    }
    const updated = await repo.updateDelivery(delivery.id, { status });

    const client = await repo.findUserById(delivery.client_id);
    notifyDeliveryStatus(updated, client, status).catch(e => console.error('[notify status]', e));

    res.json(updated);
  } catch (err) {
    console.error('[deliveries/status]', err);
    res.status(500).json({ error: 'Erro ao atualizar o status.' });
  }
});

// Entregador envia localização (GPS). Isso apenas grava uma linha em
// location_updates — o Supabase Realtime cuida de empurrar isso ao vivo
// para quem estiver inscrito no canal da entrega (cliente/admin), sem
// precisarmos manter nenhuma conexão WebSocket no backend.
router.post('/:id/location', requireRole('entregador'), async (req, res) => {
  const { lat, lng } = req.body || {};
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    return res.status(400).json({ error: 'lat e lng numéricos são obrigatórios.' });
  }
  try {
    const delivery = await repo.getDelivery(req.params.id);
    if (!delivery) return res.status(404).json({ error: 'Entrega não encontrada.' });
    if (delivery.driver_id !== req.user.id) {
      return res.status(403).json({ error: 'Esta entrega não está atribuída a você.' });
    }
    await repo.insertLocation(delivery.id, lat, lng);
    res.json({ ok: true });
  } catch (err) {
    console.error('[deliveries/location]', err);
    res.status(500).json({ error: 'Erro ao registrar localização.' });
  }
});

module.exports = router;
