-- The customer's side of the khata, in the customer's own app:
--   orders     "4 पारले जी, 2 मैगी" sent to the shop; the shopkeeper (or मुनीम जी)
--              accepts or declines; the customer then says whether it arrived, with feedback.
--   cust_notes things the customer tells the shop: an entry is wrong, "I paid",
--              "I will pay by <date>".
-- Both point at the shop and the customer's phone, not at the customer row,
-- because a backup sync rewrites customer rows.
create table if not exists orders (
  id                 uuid primary key default gen_random_uuid(),
  shop_id            uuid not null references shops (id) on delete cascade,
  phone              text not null,
  customer_name      text not null default '',
  text               text not null,
  status             text not null default 'new' check (status in ('new', 'accepted', 'declined', 'cancelled')),
  total              numeric(12, 2),
  entry_client_id    text,
  reason             text not null default '',
  received           boolean,
  feedback           text not null default '',
  created_at         timestamptz not null default now(),
  decided_at         timestamptz,
  received_at        timestamptz
);
create index if not exists orders_shop on orders (shop_id, created_at desc);
create index if not exists orders_phone on orders (phone, created_at desc);

create table if not exists cust_notes (
  id                 uuid primary key default gen_random_uuid(),
  shop_id            uuid not null references shops (id) on delete cascade,
  phone              text not null,
  customer_name      text not null default '',
  kind               text not null check (kind in ('wrong', 'paid', 'promise')),
  entry_client_id    text,
  amount             numeric(12, 2),
  due_date           date,
  note               text not null default '',
  status             text not null default 'open' check (status in ('open', 'done')),
  created_at         timestamptz not null default now(),
  done_at            timestamptz
);
create index if not exists cust_notes_shop on cust_notes (shop_id, created_at desc);
create index if not exists cust_notes_phone on cust_notes (phone, created_at desc);

-- Opening hours, shown to customers next to the online dot ("सुबह 8 से रात 10")
alter table shops add column if not exists hours text not null default '';
