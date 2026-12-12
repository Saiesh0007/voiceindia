-- Load and back up a shop's whole ledger in one round trip each.
-- Phones reach the database over mobile data, where every round trip costs
-- hundreds of milliseconds, so this runs inside Postgres instead of as a dozen
-- separate queries.

-- The whole ledger in the phone app's own format.
create or replace function bk_export(p_shop uuid) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'version', 1, 'lang', s.lang, 'voiceReplies', s.voice_replies, 'consent', s.consent,
    'shop', jsonb_build_object('name', s.name, 'latin', s.latin, 'upi', s.upi),
    'customers', coalesce((select jsonb_agg(jsonb_build_object('id', c.client_id, 'name', c.name, 'latin', c.latin, 'phone', c.phone,
        'lang', c.lang, 'note', c.note, 'noteLatin', c.note_latin, 'added', c.added) order by c.created_at, c.client_id)
      from customers c where c.shop_id = s.id), '[]'::jsonb),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', e.client_id, 'cid', c.client_id, 'type', e.type, 'amount', e.amount,
        'items', e.items, 'at', (extract(epoch from e.at) * 1000)::bigint, 'via', e.via, 'transcript', e.transcript,
        'lines', e.lines, 'stockOut', e.stock_out, 'consent', e.consent) order by e.at)
      from entries e join customers c on c.id = e.customer_id where e.shop_id = s.id), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.client_id, 'name', i.name, 'latin', i.latin, 'unit', i.unit,
        'price', i.price, 'words', i.words)) from items i where i.shop_id = s.id), '[]'::jsonb),
    'prices', coalesce((select jsonb_object_agg(p.item_id, p.price) from prices p where p.shop_id = s.id), '{}'::jsonb),
    'stock', coalesce((select jsonb_object_agg(k.item_id, k.qty) from stock k where k.shop_id = s.id), '{}'::jsonb),
    'sales', coalesce((select jsonb_agg(jsonb_build_object('id', x.client_id, 'at', (extract(epoch from x.at) * 1000)::bigint,
        'lines', x.lines, 'total', x.total, 'stockOut', x.stock_out) order by x.at) from sales x where x.shop_id = s.id), '[]'::jsonb),
    'reminded', coalesce((select jsonb_object_agg(r.customer_client_id, (extract(epoch from r.at) * 1000)::bigint)
      from reminders r where r.shop_id = s.id), '{}'::jsonb),
    'remindAmt', coalesce((select jsonb_object_agg(r.customer_client_id, jsonb_build_object('at', (extract(epoch from r.at) * 1000)::bigint, 'amount', r.amount))
      from reminders r where r.shop_id = s.id and r.amount is not null), '{}'::jsonb),
    'unmatched', coalesce((select jsonb_agg(jsonb_build_object('id', u.client_id, 'amount', u.amount, 'at', (extract(epoch from u.at) * 1000)::bigint,
        'transcript', u.transcript) order by u.at) from unmatched_payments u where u.shop_id = s.id), '[]'::jsonb),
    -- the phone numbers its entries e1, e2, ...: carry on from the highest
    'seq', coalesce((select max(substring(e.client_id from '^e([0-9]{1,15})$')::bigint) from entries e where e.shop_id = s.id), 0)
  )
  from shops s where s.id = p_shop
$$;

-- Replace the shop's ledger with the phone's copy (already checked and cleaned by the server).
create or replace function bk_import(p_shop uuid, d jsonb) returns jsonb language plpgsql as $$
declare
  n_c int; n_e int; n_i int; n_s int;
begin
  perform 1 from shops where id = p_shop for update; -- one backup at a time per shop
  if not found then raise exception 'no shop %', p_shop; end if;

  delete from customers where shop_id = p_shop; -- entries go with them
  delete from items where shop_id = p_shop;
  delete from prices where shop_id = p_shop;
  delete from stock where shop_id = p_shop;
  delete from sales where shop_id = p_shop;
  delete from reminders where shop_id = p_shop;
  delete from unmatched_payments where shop_id = p_shop;

  insert into customers (shop_id, client_id, name, latin, phone, note, note_latin, lang, added)
  select p_shop, client_id, name, coalesce(latin, ''), coalesce(phone, ''), note, note_latin, coalesce(lang, 'hi'), coalesce(added, false)
  from jsonb_to_recordset(coalesce(d->'customers', '[]')) as x(client_id text, name text, latin text, phone text, note text, note_latin text, lang text, added boolean);
  get diagnostics n_c = row_count;

  insert into entries (shop_id, customer_id, client_id, type, amount, items, lines, via, transcript, at, stock_out, consent)
  select p_shop, cu.id, x.client_id, x.type, x.amount, coalesce(x.items, '[]'), x.lines, coalesce(x.via, 'voice'), coalesce(x.transcript, ''), x.at, x.stock_out, coalesce(x.consent, false)
  from jsonb_to_recordset(coalesce(d->'entries', '[]')) as x(client_id text, cid text, type text, amount numeric, items jsonb, lines jsonb,
    via text, transcript text, at timestamptz, stock_out jsonb, consent boolean)
  join customers cu on cu.shop_id = p_shop and cu.client_id = x.cid;
  get diagnostics n_e = row_count;

  insert into items (shop_id, client_id, name, latin, unit, price, words)
  select p_shop, client_id, name, coalesce(latin, ''), unit, price, coalesce(words, '[]')
  from jsonb_to_recordset(coalesce(d->'items', '[]')) as x(client_id text, name text, latin text, unit text, price numeric, words jsonb);
  get diagnostics n_i = row_count;

  insert into prices (shop_id, item_id, price)
  select p_shop, item_id, price from jsonb_to_recordset(coalesce(d->'prices', '[]')) as x(item_id text, price numeric);
  insert into stock (shop_id, item_id, qty)
  select p_shop, item_id, qty from jsonb_to_recordset(coalesce(d->'stock', '[]')) as x(item_id text, qty numeric);

  insert into sales (shop_id, client_id, at, lines, total, stock_out)
  select p_shop, client_id, at, coalesce(lines, '[]'), total, coalesce(stock_out, '{}')
  from jsonb_to_recordset(coalesce(d->'sales', '[]')) as x(client_id text, at timestamptz, lines jsonb, total numeric, stock_out jsonb);
  get diagnostics n_s = row_count;

  insert into reminders (shop_id, customer_client_id, at, amount)
  select p_shop, customer_client_id, at, amount from jsonb_to_recordset(coalesce(d->'reminders', '[]')) as x(customer_client_id text, at timestamptz, amount numeric);
  insert into unmatched_payments (shop_id, client_id, amount, at, transcript)
  select p_shop, client_id, amount, at, coalesce(transcript, '') from jsonb_to_recordset(coalesce(d->'unmatched', '[]')) as x(client_id text, amount numeric, at timestamptz, transcript text);

  update shops set
    name = coalesce(nullif(d->'shop'->>'name', ''), name),
    latin = coalesce(d->'shop'->>'latin', latin),
    upi = coalesce(d->'shop'->>'upi', upi),
    lang = case when d->>'lang' in ('hi', 'mr', 'en') then d->>'lang' else lang end,
    voice_replies = coalesce((d->>'voiceReplies')::boolean, voice_replies),
    consent = coalesce((d->>'consent')::boolean, consent),
    synced_at = now()
  where id = p_shop;

  return jsonb_build_object('customers', n_c, 'entries', n_e, 'items', n_i, 'sales', n_s);
end
$$;
