-- Bolo Khata: accounts, sessions and the ledger.
-- Money is numeric(12,2), never float. Stock can't go below zero.
-- Records the phone app creates keep its own id (client_id), so the offline
-- ledger and the server copy line up when they sync.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- accounts
create table users (
  id              uuid primary key default gen_random_uuid(),
  role            text not null check (role in ('admin', 'shopkeeper', 'customer')),
  phone           text,                      -- shopkeepers and customers log in with phone + PIN
  username        text,                      -- the admin logs in with a username + password
  name            text not null default '',
  secret_hash     text not null,             -- scrypt hash of the PIN or password
  disabled        boolean not null default false,
  failed_attempts int not null default 0,
  locked_until    timestamptz,
  created_at      timestamptz not null default now(),
  last_login_at   timestamptz,
  check ((role = 'admin') = (username is not null)),
  check ((role = 'admin') or phone ~ '^[6-9][0-9]{9}$')
);
-- One shopkeeper account and one customer account per phone number.
create unique index users_role_phone on users (role, phone) where phone is not null;
create unique index users_username on users (username) where username is not null;

create table sessions (
  token_hash text primary key,               -- sha256 of the bearer token; the token itself is never stored
  user_id    uuid not null references users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_user on sessions (user_id);

create table login_events (
  id      bigserial primary key,
  user_id uuid references users (id) on delete set null,
  role    text not null,
  success boolean not null,
  at      timestamptz not null default now()
);
create index login_events_at on login_events (at);

-- ---------------------------------------------------------------- shops
create table shops (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null unique references users (id) on delete cascade,
  name          text not null,
  latin         text not null default '',
  upi           text not null default '',
  lang          text not null default 'hi' check (lang in ('hi', 'mr', 'en')),
  voice_replies boolean not null default true,
  consent       boolean not null default true,
  is_demo       boolean not null default false,
  created_at    timestamptz not null default now(),
  synced_at     timestamptz
);

create table customers (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references shops (id) on delete cascade,
  client_id  text not null,
  name       text not null,
  latin      text not null default '',
  phone      text not null default '',
  note       text,
  note_latin text,
  lang       text not null default 'hi',
  added      boolean not null default false,
  created_at timestamptz not null default now(),
  unique (shop_id, client_id)
);
-- A customer account sees every shop whose customer record has their phone.
create index customers_phone on customers (phone) where phone <> '';

create table entries (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references shops (id) on delete cascade,
  customer_id uuid not null references customers (id) on delete cascade,
  client_id   text not null,
  type        text not null check (type in ('credit', 'payment')),
  amount      numeric(12, 2) not null check (amount > 0),
  items       jsonb not null default '[]',
  lines       jsonb,
  via         text not null default 'voice',
  transcript  text not null default '',
  at          timestamptz not null,
  stock_out   jsonb,
  consent     boolean not null default false,
  unique (shop_id, client_id)
);
create index entries_shop_at on entries (shop_id, at);
create index entries_customer on entries (customer_id);

-- The shop's own items, taught by voice.
create table items (
  shop_id   uuid not null references shops (id) on delete cascade,
  client_id text not null,
  name      text not null,
  latin     text not null default '',
  unit      text,
  price     numeric(12, 2),
  words     jsonb not null default '[]',
  primary key (shop_id, client_id)
);

-- The shop's prices for built-in items (item_id like 'parleg').
create table prices (
  shop_id uuid not null references shops (id) on delete cascade,
  item_id text not null,
  price   numeric(12, 2) not null check (price >= 0),
  primary key (shop_id, item_id)
);

create table stock (
  shop_id uuid not null references shops (id) on delete cascade,
  item_id text not null,
  qty     numeric(14, 3) not null check (qty >= 0),
  primary key (shop_id, item_id)
);

create table sales (
  id        uuid primary key default gen_random_uuid(),
  shop_id   uuid not null references shops (id) on delete cascade,
  client_id text not null,
  at        timestamptz not null,
  lines     jsonb not null default '[]',
  total     numeric(12, 2) not null check (total >= 0),
  stock_out jsonb not null default '{}',
  unique (shop_id, client_id)
);
create index sales_shop_at on sales (shop_id, at);

create table reminders (
  shop_id            uuid not null references shops (id) on delete cascade,
  customer_client_id text not null,
  at                 timestamptz not null,
  amount             numeric(12, 2),
  primary key (shop_id, customer_client_id)
);

create table unmatched_payments (
  shop_id    uuid not null references shops (id) on delete cascade,
  client_id  text not null,
  amount     numeric(12, 2) not null check (amount > 0),
  at         timestamptz not null,
  transcript text not null default '',
  primary key (shop_id, client_id)
);

-- One-time codes a shopkeeper gives a customer to activate their account.
create table invites (
  code_hash          text primary key,
  shop_id            uuid not null references shops (id) on delete cascade,
  customer_client_id text not null,
  phone              text not null,
  expires_at         timestamptz not null,
  used_at            timestamptz
);
