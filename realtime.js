// Assinatura de canais Supabase Realtime — substitui o Socket.io.
// Funciona diretamente do navegador com a ANON KEY (somente leitura),
// compatível com deploy serverless (Vercel), já que não depende de nenhuma
// conexão WebSocket mantida pelo nosso backend.

function getSupabaseClient() {
  if (!window.supabase || !window.VELTRIX_CONFIG) return null;
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = window.VELTRIX_CONFIG;
  if (!SUPABASE_URL || SUPABASE_URL.includes('SEU-PROJETO')) {
    console.warn('Configure public/js/config.js com a URL/anon key do seu projeto Supabase para ativar o rastreamento em tempo real.');
    return null;
  }
  return window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
}

// Chama onUpdate({lat, lng, created_at}) a cada nova localização inserida
// para uma entrega específica.
function subscribeToDeliveryLocation(deliveryId, onUpdate) {
  const client = getSupabaseClient();
  if (!client) return null;
  return client
    .channel(`location:${deliveryId}`)
    .on('postgres_changes', {
      event: 'INSERT', schema: 'public', table: 'location_updates',
      filter: `delivery_id=eq.${deliveryId}`,
    }, (payload) => onUpdate(payload.new))
    .subscribe();
}

// Chama onChange(payload) sempre que qualquer entrega for criada/atualizada.
// Usado no painel do cliente e no painel administrativo para refletir status
// e atribuições sem precisar dar F5.
function subscribeToDeliveryChanges(onChange) {
  const client = getSupabaseClient();
  if (!client) return null;
  return client
    .channel('deliveries-changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'deliveries' }, onChange)
    .subscribe();
}

function unsubscribe(channel) {
  if (!channel) return;
  const client = getSupabaseClient();
  if (client) client.removeChannel(channel);
}
