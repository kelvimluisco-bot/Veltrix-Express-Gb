const supabase = require('./supabase');

function unwrap({ data, error }) {
  if (error) {
    const err = new Error(error.message || 'Erro de banco de dados.');
    err.cause = error;
    throw err;
  }
  return data;
}

// ---------- Usuários ----------
async function createUser({ name, email, phone, passwordHash, role }) {
  return unwrap(await supabase
    .from('users')
    .insert({ name, email, phone: phone || null, password_hash: passwordHash, role })
    .select()
    .single());
}

async function findUserByEmail(email) {
  const { data, error } = await supabase.from('users').select('*').eq('email', email).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

async function findUserById(id) {
  const { data, error } = await supabase.from('users').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

async function listUsers() {
  return unwrap(await supabase.from('users').select('id, name, email, phone, role, created_at').order('created_at', { ascending: false }));
}

async function listDrivers() {
  return unwrap(await supabase.from('users').select('id, name, email, phone').eq('role', 'entregador'));
}

// ---------- Entregas ----------
// Inclui os nomes de cliente/entregador via embed do PostgREST (join),
// para o frontend não precisar de uma segunda chamada.
const DELIVERY_SELECT = '*, client:users!client_id(name,email,phone), driver:users!driver_id(name,email,phone)';

async function createDelivery(payload) {
  return unwrap(await supabase.from('deliveries').insert(payload).select(DELIVERY_SELECT).single());
}

async function getDelivery(id) {
  const { data, error } = await supabase.from('deliveries').select(DELIVERY_SELECT).eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

async function listDeliveriesByClient(clientId) {
  return unwrap(await supabase.from('deliveries').select(DELIVERY_SELECT).eq('client_id', clientId).order('created_at', { ascending: false }));
}

async function listDeliveriesByDriver(driverId) {
  return unwrap(await supabase.from('deliveries').select(DELIVERY_SELECT).eq('driver_id', driverId).order('created_at', { ascending: false }));
}

async function listAllDeliveries() {
  return unwrap(await supabase.from('deliveries').select(DELIVERY_SELECT).order('created_at', { ascending: false }));
}

async function updateDelivery(id, patch) {
  return unwrap(await supabase.from('deliveries').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id).select(DELIVERY_SELECT).single());
}

// ---------- Localização (rastreamento) ----------
async function insertLocation(deliveryId, lat, lng) {
  return unwrap(await supabase.from('location_updates').insert({ delivery_id: deliveryId, lat, lng }).select().single());
}

async function getLastLocation(deliveryId) {
  const { data, error } = await supabase
    .from('location_updates')
    .select('*')
    .eq('delivery_id', deliveryId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

// ---------- Pagamentos ----------
async function createPayment(payload) {
  return unwrap(await supabase.from('payments').insert(payload).select().single());
}

async function getPaymentByOrderId(orderId) {
  const { data, error } = await supabase.from('payments').select('*').eq('order_id', orderId).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

async function getPaymentByDelivery(deliveryId) {
  const { data, error } = await supabase
    .from('payments')
    .select('*')
    .eq('delivery_id', deliveryId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

async function updatePayment(id, patch) {
  return unwrap(await supabase.from('payments').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id).select().single());
}

module.exports = {
  createUser, findUserByEmail, findUserById, listUsers, listDrivers,
  createDelivery, getDelivery, listDeliveriesByClient, listDeliveriesByDriver, listAllDeliveries, updateDelivery,
  insertLocation, getLastLocation,
  createPayment, getPaymentByOrderId, getPaymentByDelivery, updatePayment,
};
