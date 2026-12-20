alter table notifications
  add column if not exists source_key text;

create unique index if not exists notifications_user_source_key_unique
  on notifications (user_id, source_key)
  where source_key is not null;
