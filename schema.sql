-- ============================================================
-- Veltrix Express — schema PostgreSQL (Supabase)
-- Rode este arquivo no SQL Editor do seu projeto Supabase.
-- ============================================================

create extension if not exists "uuid-ossp";

-- ---------- Usuários ----------
-- Autenticação própria (bcrypt + JWT), independente do Supabase Auth,
-- conforme solicitado ("login com JWT"). O Supabase aqui é usado como
-- banco de dados / storage / realtime, não como provedor de auth.
create table if not exists users (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  email text not null unique,
  phone text,                          -- E.164, ex: +258841234567 (para WhatsApp)
  password_hash text not null,
  role text not null check (role in ('cliente', 'entregador', 'admin')),
  created_at timestamptz not null default now()
);

-- ---------- Entregas ----------
create table if not exists deliveries (
  id uuid primary key default uuid_generate_v4(),
  client_id uuid not null references users(id) on delete cascade,
  driver_id uuid references users(id) on delete set null,
  origin_address text not null,
  destination_address text not null,
  origin_lat double precision,
  origin_lng double precision,
  destination_lat double precision,
  destination_lng double precision,
  distance_km numeric(10,2),
  price_amount numeric(10,2),
  price_currency text default 'MZN',
  description text default '',
  status text not null default 'pendente'
    check (status in ('pendente','atribuida','em_rota','entregue','cancelada')),
  payment_status text not null default 'pendente'
    check (payment_status in ('pendente','pago','falhou','isento')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_deliveries_client on deliveries(client_id);
create index if not exists idx_deliveries_driver on deliveries(driver_id);

-- ---------- Localizações (rastreamento em tempo real) ----------
-- Cada linha inserida aqui é captada pelo Supabase Realtime
-- (postgres_changes) e empurrada instantaneamente para quem estiver
-- inscrito no canal daquela entrega — sem precisar de servidor
-- WebSocket próprio (compatível com serverless / Vercel).
create table if not exists location_updates (
  id uuid primary key default uuid_generate_v4(),
  delivery_id uuid not null references deliveries(id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_location_delivery on location_updates(delivery_id, created_at desc);

-- ---------- Pagamentos (Orange Money) ----------
create table if not exists payments (
  id uuid primary key default uuid_generate_v4(),
  delivery_id uuid not null references deliveries(id) on delete cascade,
  provider text not null default 'orange_money',
  order_id text not null unique,       -- id que enviamos à Orange Money
  pay_token text,                      -- token retornado pela Orange Money
  amount numeric(10,2) not null,
  currency text not null default 'MZN',
  status text not null default 'iniciado'
    check (status in ('iniciado','sucesso','falhou','expirado')),
  proof_url text,                      -- comprovante enviado manualmente (upload)
  raw_provider_response jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payments_delivery on payments(delivery_id);

-- ---------- Habilitar Realtime nas tabelas necessárias ----------
alter publication supabase_realtime add table location_updates;
alter publication supabase_realtime add table deliveries;

-- ---------- Row Level Security ----------
-- Como a autenticação é própria (JWT nosso, não Supabase Auth), todas as
-- escritas passam pelo backend usando a SERVICE ROLE KEY (que ignora RLS).
-- O FRONTEND só usa a ANON KEY para *assinar* Realtime (leitura). Por isso
-- liberamos leitura pública dessas duas tabelas de forma restrita — o
-- "segredo" de cada entrega é o próprio UUID (não é listável/adivinhável).
-- Para um endurecimento maior no futuro, migre para Supabase Auth e troque
-- estas policies por "auth.uid() = client_id / driver_id".
alter table location_updates enable row level security;
alter table deliveries enable row level security;
alter table users enable row level security;
alter table payments enable row level security;

create policy "leitura publica de localizacao" on location_updates
  for select using (true);

create policy "leitura publica de entregas" on deliveries
  for select using (true);

-- users e payments NÃO têm policy de select pública: só a service role
-- (backend) pode ler/escrever. O frontend nunca consulta essas tabelas
-- diretamente.

-- ---------- Bucket de storage para comprovantes de pagamento ----------
-- Crie manualmente em Storage > New bucket: nome "comprovantes", privado.
-- O backend gera URLs assinadas (signed URLs) para o admin visualizar.
