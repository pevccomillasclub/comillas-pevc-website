-- OPTIONAL, run only once access codes are retired (COMILLAS_SSO_ENABLED = true and
-- the "Use an access code instead" option removed from index.html).
--
-- Makes the sprint catalog readable only by people signed in with a Comillas
-- account. Until then it must stay public, because code-based access reads it
-- with the public key.

drop policy if exists "deal_sprints public read" on public.deal_sprints;

create policy "deal_sprints comillas read"
  on public.deal_sprints for select
  to authenticated
  using (
    lower(auth.jwt() ->> 'email') like '%@comillas.edu'
    or lower(auth.jwt() ->> 'email') like '%@alu.comillas.edu'
  );
