-- Seat inventory: one row per seat that has been sold for a show.
-- The PRIMARY KEY (show_key, seat_id) is the guarantee that a seat can never be sold twice,
-- whatever the clients do. Clients never touch the table; they call the functions below.

create table if not exists public.show_seats (
  show_key   text        not null,
  seat_id    text        not null,
  user_id    uuid        not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (show_key, seat_id)
);

alter table public.show_seats enable row level security;
-- Deliberately no policies: nobody can read or write the table directly, so other
-- people's user ids are never exposed.

-- Which seats are already sold for a show (seat ids only).
create or replace function public.get_taken_seats(p_show_key text)
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(seat_id order by seat_id), '{}')
  from public.show_seats
  where show_key = p_show_key
$$;

-- Sell seats to the signed-in user, all or nothing. If any seat is already taken the
-- whole call fails with 'seat_taken' and nothing is written.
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
end;
$$;

-- Give seats back (for example when saving the booking failed). Only your own.
create or replace function public.release_seats(p_show_key text, p_seat_ids text[])
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.show_seats
  where show_key = p_show_key
    and seat_id = any(p_seat_ids)
    and user_id = auth.uid()
$$;

revoke all on function public.get_taken_seats(text)        from public;
revoke all on function public.claim_seats(text, text[])    from public;
revoke all on function public.release_seats(text, text[])  from public;
grant execute on function public.get_taken_seats(text)       to anon, authenticated;
grant execute on function public.claim_seats(text, text[])   to authenticated;
grant execute on function public.release_seats(text, text[]) to authenticated;
