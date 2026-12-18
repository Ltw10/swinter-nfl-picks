-- updated_by and created_by can be a player id or the importer label.
alter table swinter.picks drop constraint if exists picks_updated_by_fkey;
alter table swinter.ledger_entries drop constraint if exists ledger_entries_created_by_fkey;
