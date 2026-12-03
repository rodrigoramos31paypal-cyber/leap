-- Weight records store integer grams; all existing records keep their units/values.
alter table public.leap_record_categories drop constraint leap_record_categories_unit_check;
alter table public.leap_record_categories add constraint leap_record_categories_unit_check
check(unit in ('seconds','repetitions','metres','steps','activities','kilograms'));
