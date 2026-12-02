-- Apply only once the compatible frontend is confirmed live.
update public.leap_record_categories set unit='activities'
where title='Mais atividades num mês' and unit='repetitions' and direction='higher' and monthly=false;
update public.leap_record_categories set division_mode='gendered' where id in ('plank','run1','run5');
