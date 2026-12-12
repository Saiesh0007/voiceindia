-- The shop's own profile: a logo, a photo of the shop front, its address and
-- where it is on the map. Images are small JPEGs (shrunk on the phone) kept as
-- data URLs; the logo is about 20 KB and the photo about 150 KB.
alter table shops
  add column if not exists logo       text,
  add column if not exists photo      text,
  add column if not exists address    text not null default '',
  add column if not exists lat        double precision,
  add column if not exists lng        double precision,
  add column if not exists profile_at timestamptz;
