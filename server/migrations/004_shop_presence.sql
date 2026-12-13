-- When the shopkeeper's app was last open, so customers can see whether the
-- shop is online: a green dot while the owner is logged in with the app open,
-- red otherwise. The app checks in once a minute; logging out clears it.
alter table shops add column if not exists seen_at timestamptz;
