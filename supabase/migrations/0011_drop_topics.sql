-- Focus — drop Topic from the domain model (ADR-0008)
--
-- Source of truth: ais repo → projects/focus/decisions/adr-0008-remove-topic-from-the-domain-model.md
-- (Accepted 2026-11-30) and projects/focus/feature-brief-remove-topics.md.
-- Rule 8 (no orphan tasks) and Rule 15 are retired (numbers kept); Rule 12 loses
-- "grouped by topic". The schema goes from five tables to four.
--
-- ⚠️ ONE-WAY. Every task loses its topic, so dump the history BEFORE running this:
--
--     pg_dump --data-only -t topics "$DATABASE_URL" > topics.sql
--     psql "$DATABASE_URL" -c "\copy (select id, topic_id from tasks) to 'task_topics.csv' csv header"
--
-- Keep both files OUTSIDE the focus and ais repos. Then read the counts (topics,
-- tasks per topic, share in Inbox). If most tasks sit in deliberately chosen,
-- non-Inbox topics, STOP — that is ADR-0008's Revisit Trigger 1.
--
-- The two functions that took a topic are DROPPED AND RECREATED, not replaced:
-- `create or replace` with a different argument list makes a second overload
-- and leaves the old one callable. Both keep their names, so `lib/store/`'s rpc
-- calls change only by losing `p_topic_id`. Like 0002 and 0004, neither is
-- security definer and neither has grants: they run as the invoker, under RLS.

drop function if exists start_focus_on_new_task(uuid, text, text, text, int);
drop function if exists promote_filler(uuid, text, text, int, session_status, uuid);

-- ============================================================================
-- start_focus_on_new_task — the gate, for a task that does not exist yet
-- ============================================================================
-- Unchanged from 0004 except that the task has no topic. Still composes
-- `start_focus_session` rather than copying it, so the Rule 1 raise in the
-- callee still rolls back the task insert with it (see 0004's header).

create function start_focus_on_new_task(
  p_what        text,
  p_why         text,
  p_finish_line text,
  p_interval    int
)
returns sessions
language plpgsql
as $$
declare
  t tasks;
  s sessions;
begin
  insert into tasks (what, status)
  values (p_what, 'backlog')
  returning * into t;

  select * into s from start_focus_session(
    t.id, p_what, p_why, p_finish_line, p_interval
  );

  return s;
end;
$$;

-- ============================================================================
-- promote_filler — Gap 26, unchanged except effect (2)
-- ============================================================================
-- Four effects, one transaction, in this order (see 0002 for the reasoning):
--   1. close the filler child           `switched`
--   2. create a Task from its `what`    (no topic — there is none to default to)
--   3. INSERT a new `focus` session     parented to the closed filler (lineage)
--   4. close the grandparent            with the submitted disposition

create function promote_filler(
  p_filler_id          uuid,
  p_why                text,
  p_finish_line        text,
  p_interval           int,
  p_grandparent_status session_status
)
returns sessions
language plpgsql
as $$
declare
  filler      sessions;
  grandparent sessions;
  v_task_id   uuid;
  promoted    sessions;
begin
  select * into filler from sessions where id = p_filler_id for update;
  if not found then
    raise exception 'No such session %', p_filler_id using errcode = 'no_data_found';
  end if;
  if filler.kind <> 'filler' then
    raise exception 'Only a filler session can be promoted' using errcode = 'check_violation';
  end if;
  if filler.status <> 'active' then
    raise exception 'Filler session % is not active (it is %)', p_filler_id, filler.status
      using errcode = 'check_violation';
  end if;

  select * into grandparent from sessions where id = filler.parent_session_id for update;
  if not found or grandparent.status <> 'suspended' then
    raise exception 'The suspended parent of filler % is not available to close', p_filler_id
      using errcode = 'check_violation';
  end if;

  -- (1) close the filler.
  update sessions
     set status = 'switched', ended_at = now()
   where id = p_filler_id;

  -- (2) the Task.
  insert into tasks (what, why, finish_line, status)
  values (filler.what, p_why, p_finish_line, 'today')
  returning id into v_task_id;

  -- (3) the new focus session, parented to the CLOSED filler.
  insert into sessions (task_id, kind, parent_session_id, what, why, finish_line,
                        status, check_in_interval_minutes)
  values (v_task_id, 'focus', p_filler_id, filler.what, p_why, p_finish_line,
          'active', p_interval)
  returning * into promoted;

  -- (4) close the grandparent with the submitted disposition.
  update sessions
     set status = p_grandparent_status, ended_at = now()
   where id = grandparent.id;

  return promoted;
end;
$$;

-- ============================================================================
-- The data. Column first (its FK and `tasks_topic_id` index go with it), then
-- the table (its RLS policies and `topics_name_ci` go with it), then the enum.
-- ============================================================================

alter table tasks drop column if exists topic_id;
drop table if exists topics;
drop type if exists topic_status;
