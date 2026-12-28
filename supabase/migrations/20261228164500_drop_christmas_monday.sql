-- Added slates do not open a Monday. Remove the Christmas Special Monday that the old rule created.

delete from swinter.ledger_entries
where week_id in (
  select monday.id
  from swinter.weeks as monday
  join swinter.weeks as parent on parent.id = monday.parent_week_id
  where monday.monday_rule
    and monday.status not in ('settled', 'locked')
    and parent.label !~* '^week\s+\d+$'
    and parent.label !~* '^opening day$'
    and parent.label !~* 'thank'
);

delete from swinter.weeks as monday
using swinter.weeks as parent
where monday.parent_week_id = parent.id
  and monday.monday_rule
  and monday.status not in ('settled', 'locked')
  and parent.label !~* '^week\s+\d+$'
  and parent.label !~* '^opening day$'
  and parent.label !~* 'thank';
