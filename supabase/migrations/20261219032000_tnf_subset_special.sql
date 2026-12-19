-- TNF Special is a special because only a subset of the group picked.

update swinter.weeks
set type = 'special'
where id = 'week-14-tnf-special'
  and label = 'TNF Special';
