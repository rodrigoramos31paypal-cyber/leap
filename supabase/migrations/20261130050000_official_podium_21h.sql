-- The competition closes at 21:00 Lisbon on the final day; month navigation still rolls at midnight.
do $$ declare d text;begin
 d:=pg_get_functiondef('public.leap_prepare_podium(uuid,date,boolean)'::regprocedure);
 d:=replace(d,$old$v_provisional:=v_local<(p_period+interval '1 month');$old$,$new$v_provisional:=v_local<(p_period+interval '1 month'-interval '3 hours');$new$);
 d:=replace(d,'not p_refresh or exists','not p_refresh or exists(select 1 from public.leap_podium_drafts where id=v_id and provisional=false) or exists');
 d:=replace(d,'Classificação provisória · fecho à meia-noite','Prévia do pódio · ainda em preparação');
 d:=replace(d,'Classificação do mês encerrado','Resultados oficiais · competição encerrada às 21h');
 d:=replace(d,'O ranking fecha à meia-noite, à hora de Portugal continental.','A competição encerra às 21h do último dia do mês, à hora de Portugal continental.');
 execute d;
 d:=pg_get_functiondef('public.leap_publish_podium(uuid,uuid,text,text,timestamptz)'::regprocedure);
 d:=replace(d,'if d.generated_at<>p_expected then', 'if d.provisional then raise exception ''A competição ainda não encerrou às 21h.'';end if; if d.generated_at<>p_expected then');
 execute d;
end $$;
update public.leap_podium_drafts
set provisional=false,
 body=split_part(body,E'\n\nClassificação provisória,',1),
 svg=replace(svg,'Classificação provisória · fecho à meia-noite','Resultados oficiais · competição encerrada às 21h'),
 jpeg=null,generated_at=now()
where published_announcement_id is null and provisional=true
 and now()>=((period+interval '1 month'-interval '3 hours') at time zone 'Europe/Lisbon');
create function public.leap_ranking_close_guard() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.status='validated' and old.status is distinct from 'validated'
 and new.activity_date>=date '2026-11-01'
 and now()>=((date_trunc('month',new.activity_date::timestamp)+interval '1 month'-interval '3 hours') at time zone 'Europe/Lisbon') then
 raise exception 'A competição deste mês encerrou às 21h. Esta atividade já não pode ser aprovada para o ranking; podes rejeitá-la.';
 end if;
 return new;
end $$;
create trigger leap_ranking_close_guard before update of status on public.activities
for each row execute function public.leap_ranking_close_guard();
