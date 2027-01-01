-- Encrypted recovery job only. No changes to web or service role privileges.
do $$
begin
 if exists(select 1 from pg_roles where rolname='dearly_snapshot') then
  grant select on public.payout_accounts,public.payout_transfers,public.hosted_checkouts to dearly_snapshot;
  create policy snapshot_read on public.payout_accounts for select to dearly_snapshot using (true);
  create policy snapshot_read on public.payout_transfers for select to dearly_snapshot using (true);
  create policy snapshot_read on public.hosted_checkouts for select to dearly_snapshot using (true);
 end if;
end $$;
