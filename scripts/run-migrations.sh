set -eu

psql -v ON_ERROR_STOP=1 <<'SQL'
create table if not exists public.schema_migrations (
  filename text primary key,
  applied_at timestamptz not null default now()
);

insert into public.schema_migrations (filename)
select '0001_initial_schema.sql'
where to_regclass('public.app_users') is not null
on conflict (filename) do nothing;

insert into public.schema_migrations (filename)
select '20260506120000_initial_backend_slice.sql'
where to_regclass('public.retail_users') is not null
on conflict (filename) do nothing;
SQL

run_dir() {
  directory="$1"
  if [ ! -d "$directory" ]; then
    echo "Skipping missing migration directory: $directory"
    return 0
  fi

  found=0
  for file in "$directory"/*.sql; do
    if [ ! -f "$file" ]; then
      continue
    fi
    found=1
    filename="$(basename "$file")"
    already_applied="$(psql -tAc "select 1 from public.schema_migrations where filename = '$filename'")"
    if [ "$already_applied" = "1" ]; then
      echo "Skipping already applied migration: $file"
      continue
    fi
    echo "Applying migration: $file"
    psql -v ON_ERROR_STOP=1 -f "$file"
    psql -v ON_ERROR_STOP=1 -c "insert into public.schema_migrations (filename) values ('$filename')"
  done

  if [ "$found" -eq 0 ]; then
    echo "No SQL migrations found in: $directory"
  fi
}

run_dir /bd-local/supabase/migrations
run_dir /backend/db/migrations
