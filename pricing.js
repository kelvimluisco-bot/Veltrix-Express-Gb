// Calcula a distância de rota entre origem e destino usando a
// OpenRouteService API (geocoding + directions) e deriva o preço da entrega.
//
// Documentação: https://openrouteservice.org/dev/#/api-docs
// Necessário: variável de ambiente ORS_API_KEY (grátis em openrouteservice.org).
//
// IMPORTANTE: não foi possível testar estas chamadas neste ambiente (sem
// acesso à internet). A forma das URLs/respostas reflete a documentação da
// ORS no momento do treinamento — confirme contra a documentação atual antes
// de ir para produção, e trate erros de rede/limite de requisições.

const ORS_API_KEY = process.env.ORS_API_KEY;
const BASE_FEE = Number(process.env.PRICE_BASE_FEE || 50);       // taxa fixa
const PRICE_PER_KM = Number(process.env.PRICE_PER_KM || 15);     // por km
const CURRENCY = process.env.PRICE_CURRENCY || 'MZN';

class PricingError extends Error {}

async function geocodeAddress(address) {
  if (!ORS_API_KEY) throw new PricingError('ORS_API_KEY não configurada no servidor.');
  const url = `https://api.openrouteservice.org/geocode/search?api_key=${encodeURIComponent(ORS_API_KEY)}&text=${encodeURIComponent(address)}&size=1`;
  const res = await fetch(url);
  if (!res.ok) throw new PricingError(`Falha ao geocodificar endereço (HTTP ${res.status}).`);
  const data = await res.json();
  const feature = data.features && data.features[0];
  if (!feature) throw new PricingError(`Não encontramos o endereço: "${address}". Tente ser mais específico.`);
  const [lng, lat] = feature.geometry.coordinates;
  return { lat, lng, label: feature.properties.label };
}

async function drivingDistanceKm(origin, destination) {
  if (!ORS_API_KEY) throw new PricingError('ORS_API_KEY não configurada no servidor.');
  const url = `https://api.openrouteservice.org/v2/directions/driving-car?api_key=${encodeURIComponent(ORS_API_KEY)}&start=${origin.lng},${origin.lat}&end=${destination.lng},${destination.lat}`;
  const res = await fetch(url);
  if (!res.ok) throw new PricingError(`Falha ao calcular rota (HTTP ${res.status}).`);
  const data = await res.json();
  const meters = data.features?.[0]?.properties?.summary?.distance;
  if (typeof meters !== 'number') throw new PricingError('Não foi possível calcular a distância da rota.');
  return meters / 1000;
}

function priceForDistance(distanceKm) {
  const price = BASE_FEE + PRICE_PER_KM * distanceKm;
  return Math.round(price * 100) / 100;
}

// Função principal usada pela rota de criação de entrega.
async function calculateDeliveryPricing(originAddress, destinationAddress) {
  const origin = await geocodeAddress(originAddress);
  const destination = await geocodeAddress(destinationAddress);
  const distanceKm = await drivingDistanceKm(origin, destination);
  const price = priceForDistance(distanceKm);
  return {
    origin, destination,
    distanceKm: Math.round(distanceKm * 100) / 100,
    price,
    currency: CURRENCY,
  };
}

module.exports = { calculateDeliveryPricing, geocodeAddress, drivingDistanceKm, priceForDistance, PricingError };
