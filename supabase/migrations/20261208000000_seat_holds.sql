-- Temporary seat holds: while you pay, your seats are reserved for a few minutes so nobody else can take them.
-- A hold expires by itself; nothing needs to clean it up. A sold seat (show_seats) is permanent.

create table if not exists public.seat_holds (
  show_key   text        not null,
  seat_id    text        not null,
  user_id    uuid        not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  primary key (show_key, seat_id)
);
alter table public.seat_holds enable row level security;  -- no policies: only the functions below touch it

-- Seats you cannot pick: sold, or held by someone else right now. Your own holds are not included.
create or replace function public.get_taken_seats(p_show_key text)
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(seat_id order by seat_id), '{}') from (
    select seat_id from public.show_seats where show_key = p_show_key
    union
    select seat_id from public.seat_holds
     where show_key = p_show_key and expires_at > now() and user_id is distinct from auth.uid()
  ) t
$$;

-- Hold seats for the signed-in user, all or nothing. Returns when the hold ends.
create or replace function public.hold_seats(p_show_key text, p_seat_ids text[], p_ttl_seconds int default 480)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  wanted  int;
  held    int;
  ends_at timestamptz := now() + make_interval(secs => least(greatest(p_ttl_seconds, 60), 900));
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_show_key is null or length(p_show_key) > 200
     or coalesce(array_length(p_seat_ids, 1), 0) not between 1 and 8 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;

  if exists (select 1 from public.show_seats where show_key = p_show_key and seat_id = any(p_seat_ids)) then
    raise exception 'seat_taken' using errcode = '23505';
  end if;

  delete from public.seat_holds
   where show_key = p_show_key and seat_id = any(p_seat_ids) and expires_at <= now();

  select count(distinct s) into wanted from unnest(p_seat_ids) as s;

  with upserted as (
    insert into public.seat_holds (show_key, seat_id, user_id, expires_at)
    select distinct p_show_key, s, auth.uid(), ends_at from unnest(p_seat_ids) as s
    on conflict (show_key, seat_id) do update set expires_at = excluded.expires_at
      where public.seat_holds.user_id = auth.uid()
    returning 1
  )
  select count(*) into held from upserted;

  if held <> wanted then
    raise exception 'seat_taken' using errcode = '23505';
  end if;
  return ends_at;
end;
$$;

create or replace function public.release_holds(p_show_key text, p_seat_ids text[])
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.seat_holds
   where show_key = p_show_key and seat_id = any(p_seat_ids) and user_id = auth.uid()
$$;

-- Selling now also refuses seats that someone else is holding, and drops your own holds once sold.
create or replace function public.claim_seats(p_show_key text, p_seat_ids text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  wanted  int;
  claimed int;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_show_key is null or length(p_show_key) > 200
     or coalesce(array_length(p_seat_ids, 1), 0) not between 1 and 8 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;

  if exists (select 1 from public.seat_holds
              where show_key = p_show_key and seat_id = any(p_seat_ids)
                and expires_at > now() and user_id <> auth.uid()) then
    raise exception 'seat_taken' using errcode = '23505';
  end if;

  select count(distinct s) into wanted from unnest(p_seat_ids) as s;

  with inserted as (
    insert into public.show_seats (show_key, seat_id, user_id)
    select distinct p_show_key, s, auth.uid() from unnest(p_seat_ids) as s
    on conflict do nothing
    returning 1
  )
  select count(*) into claimed from inserted;

  if claimed <> wanted then
    raise exception 'seat_taken' using errcode = '23505';
  end if;

  delete from public.seat_holds
   where show_key = p_show_key and seat_id = any(p_seat_ids) and user_id = auth.uid();
end;
$$;

revoke all on function public.hold_seats(text, text[], int) from public;
revoke all on function public.release_holds(text, text[])   from public;
grant execute on function public.hold_seats(text, text[], int) to authenticated;
grant execute on function public.release_holds(text, text[])   to authenticated;
