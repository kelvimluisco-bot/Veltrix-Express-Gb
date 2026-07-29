# Veltrix Express

Plataforma de entregas: site institucional, cadastro/login (JWT), solicitação
de entregas com **preço automático por distância** (OpenRouteService),
pagamento por **Orange Money**, upload de comprovante, notificações por
**WhatsApp** e **e-mail**, rastreamento em tempo real (**Supabase Realtime**)
e painel administrativo completo. Preparado para deploy na **Vercel**.

## ⚠️ Leia antes de tudo — o que foi (e não foi) testado

Este projeto foi gerado em um ambiente **sem acesso à internet**. Isso significa que:

- ✅ Todo o código foi escrito e teve a **sintaxe validada** (`node --check`
  em cada arquivo), mas **nenhuma chamada real** a Supabase, OpenRouteService,
  Orange Money, WhatsApp Cloud API ou Vercel foi executada.
- ⚠️ A integração com a **Orange Money Web Payment API** segue o padrão
  documentado publicamente (OAuth2 client_credentials → criar pagamento →
  webhook de confirmação), mas os endpoints/campos exatos **variam por país**
  e exigem um **contrato de merchant ativo** com a Orange. Confirme tudo no
  portal [Orange Developer](https://developer.orange.com/apis/om-webpay) da
  sua conta antes de operar com dinheiro real.
- ⚠️ A **WhatsApp Cloud API** exige conta Business verificada, número
  aprovado e, para mensagens fora da janela de 24h, **templates
  pré-aprovados** pela Meta — o texto livre implementado aqui só funciona
  dentro dessa janela.
- Você precisará criar contas/chaves reais em cada serviço e testar o fluxo
  ponta-a-ponta você mesmo. Este README te guia por cada passo.

## Arquitetura

```
Frontend (public/*.html)  →  API (Express, api/index.js na Vercel)  →  Supabase (Postgres + Storage + Realtime)
                                        ↘ OpenRouteService (distância/preço)
                                        ↘ Orange Money (pagamento)
                                        ↘ WhatsApp Cloud API + SMTP (notificações)
```

**Por que não é mais Socket.io:** funções serverless da Vercel não mantêm
conexões persistentes — um servidor Socket.io tradicional simplesmente não
funciona nesse modelo de deploy. Por isso o rastreamento em tempo real foi
reimplementado com **Supabase Realtime**: o entregador grava sua localização
numa tabela (`location_updates`), e o Supabase distribui essa mudança
instantaneamente para quem estiver "escutando" aquela entrega no navegador
(cliente e admin), via `postgres_changes`. Nenhum servidor WebSocket próprio
é necessário — a solução correta para este stack, não uma limitação.

## 1. Configurar o Supabase

1. Crie um projeto em [supabase.com](https://supabase.com).
2. Vá em **SQL Editor** e rode o conteúdo de `schema.sql` (cria as tabelas
   `users`, `deliveries`, `location_updates`, `payments`, os índices, o RLS
   e habilita o Realtime nas tabelas necessárias).
3. Vá em **Storage** e crie um bucket chamado `comprovantes`, marcado como
   **privado**.
4. Vá em **Project Settings > API** e copie:
   - `Project URL` → `SUPABASE_URL`
   - `service_role` key (secreta!) → `SUPABASE_SERVICE_ROLE_KEY`
   - `anon` key (pública) → `SUPABASE_ANON_KEY`

## 2. Configurar as demais variáveis de ambiente

Copie `.env.example` para `.env` e preencha:

- **JWT_SECRET**: qualquer string longa e aleatória.
- **ORS_API_KEY**: crie grátis em [openrouteservice.org/dev](https://openrouteservice.org/dev/#/signup).
  Ajuste `PRICE_BASE_FEE` e `PRICE_PER_KM` (moeda em `PRICE_CURRENCY`) para a
  sua tabela de preços real.
- **ORANGE_MONEY_***: obtidos no seu contrato de merchant Orange Money
  (client id/secret, merchant key, região). As URLs de retorno/cancelamento/
  notificação devem apontar para o seu domínio publicado.
- **WHATSAPP_***: token e phone_number_id do [Meta for Developers](https://developers.facebook.com/),
  dentro do seu app com o produto WhatsApp configurado.
- **SMTP_***: credenciais de qualquer provedor SMTP (Gmail, SendGrid,
  Amazon SES, Mailtrap para testes, etc).

Depois, edite também `public/js/config.js` com a mesma `SUPABASE_URL` e a
`SUPABASE_ANON_KEY` (é pública, protegida pelas policies de RLS do
`schema.sql` — nunca coloque a service role key aqui).

## 3. Rodar localmente

Requisitos: [Node.js](https://nodejs.org) 18+.

```bash
npm install
npm run seed -- "Seu Nome" "admin@veltrixexpress.com" "escolha-uma-senha"
npm start
```

Abra **http://localhost:3000**.

## 4. Deploy na Vercel

```bash
npm install -g vercel   # se ainda não tiver
vercel login
vercel
```

Na primeira execução, a Vercel vai detectar `vercel.json` (que já roteia
`/api/*` para a função serverless em `api/index.js` e o restante para os
arquivos estáticos em `public/`). Depois:

1. No painel do projeto na Vercel, vá em **Settings > Environment
   Variables** e cadastre **todas** as variáveis do `.env.example`.
2. Rode `vercel --prod` para o deploy de produção.
3. Atualize `ORANGE_MONEY_RETURN_URL`, `ORANGE_MONEY_CANCEL_URL` e
   `ORANGE_MONEY_NOTIF_URL` com o domínio final da Vercel, e reconfigure essa
   env var lá antes do próximo deploy.
4. Rode `npm run seed -- "..."` **localmente, mas apontando para o mesmo
   Supabase de produção** (ou seja, com o `.env` local usando as mesmas
   chaves de produção) para criar o admin — o seed não roda na Vercel.

## 5. Testando o fluxo completo

1. **Cliente** se cadastra em `/register.html` (com telefone, para WhatsApp) e
   solicita uma entrega — o preço é calculado automaticamente via
   OpenRouteService.
2. **Admin** (login com a conta do seed) vê a solicitação em `/admin.html`,
   aba "Entregas", e atribui um **entregador** (que também precisa estar
   cadastrado).
3. **Cliente** paga pela Orange Money (botão na tela de detalhes) — ou
   envia um comprovante manual para o admin confirmar na aba "Pagamentos".
4. **Entregador** faz login em `/entregador.html`, abre a entrega e clica em
   "Compartilhar localização" (o navegador vai pedir permissão de GPS).
5. **Cliente** e **admin** veem a localização se atualizando ao vivo no
   mapa — isso é o Supabase Realtime funcionando.
6. Notificações por e-mail/WhatsApp disparam automaticamente ao atribuir um
   entregador, mudar o status da entrega e confirmar o pagamento.

> Geolocalização do navegador só funciona em `https://` ou `localhost`. Em
> produção na Vercel isso já vem com HTTPS automaticamente.

## Estrutura do projeto

```
veltrix-express/
  api/index.js         # entrypoint serverless (Vercel) — exporta o app Express
  app.js               # definição do Express (sem .listen)
  server.js            # entrypoint para rodar localmente (com .listen)
  vercel.json          # roteamento de deploy
  schema.sql           # schema Postgres/Supabase completo (rodar uma vez)
  .env.example
  lib/
    supabase.js         # cliente Supabase (service role — só backend)
    repo.js             # camada de acesso a dados (Postgres via Supabase)
    auth.js             # bcrypt + JWT + middlewares
    pricing.js           # geocoding + distância + preço (OpenRouteService)
    orangeMoney.js        # criação de pagamento + consulta de status
    notifications.js     # WhatsApp Cloud API + e-mail (SMTP/Nodemailer)
    upload.js            # upload de comprovantes (Supabase Storage)
    seed.js              # cria/atualiza o usuário admin
  routes/
    auth.js               # /api/auth/register, /login
    deliveries.js          # criar/listar entregas, status, localização
    admin.js                # listar tudo, atribuir entregador, confirmar pagamento
    payments.js              # iniciar pagamento, webhook, upload de comprovante
  public/
    index.html / login.html / register.html
    cliente.html            # solicitar, pagar, rastrear
    entregador.html          # status + compartilhar GPS
    admin.html                # entregas, pagamentos, usuários
    js/
      api.js                 # sessão + wrapper de fetch
      config.js               # URL/anon key do Supabase (edite aqui)
      realtime.js              # assinatura de canais Supabase Realtime
    img/logo-mark.svg, favicon.svg
```

## Segurança e próximos passos recomendados

- A autenticação é própria (bcrypt + JWT), não Supabase Auth — por isso as
  tabelas `deliveries` e `location_updates` têm uma policy de **leitura
  pública** no RLS (o "segredo" de cada entrega é o próprio UUID, que não é
  listável). Para um endurecimento maior, migre para Supabase Auth e troque
  essas policies por checagens de `auth.uid()`.
- Valide a assinatura/origem do webhook da Orange Money conforme o seu
  contrato de merchant (o código atual confia no `order_id` recebido).
- Adicione rate limiting nas rotas públicas (`/api/auth/*`,
  `/api/payments/orange-money/webhook`) antes de ir ao ar.
- Configure alertas de erro (ex: Sentry) — o handler de erro atual só
  registra no console (visível nos logs da Vercel).
