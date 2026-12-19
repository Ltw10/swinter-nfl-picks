-- A slate is special only when part of the group picks. Full-group added slates are regular weeks.

update swinter.weeks
set type = 'official'
where type = 'special'
  and monday_rule = false
  and eligible_player_ids is null
  and label !~* 'mnf|monday';
