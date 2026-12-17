alter table public.stinger_tasks
  drop constraint if exists stinger_tasks_request_check;

alter table public.stinger_tasks
  add constraint stinger_tasks_request_check
  check (char_length(request) between 3 and 40000);

alter table public.stinger_tasks
  add column if not exists context text not null default '';

alter table public.stinger_tasks
  drop constraint if exists stinger_tasks_context_check;

alter table public.stinger_tasks
  add constraint stinger_tasks_context_check
  check (char_length(context) <= 24000);
