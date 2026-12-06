-- Tiny Dino Island: 플레이 기록 · 친밀도 · 랭킹 · 방명록 (PRD §7)
-- 순간 상태(위치·속도·공·동행)는 저장하지 않는다.

create table players (
  id            uuid primary key,
  first_seen    timestamptz not null default now(),
  visits        integer not null default 0 check (visits >= 0),
  play_seconds  integer not null default 0 check (play_seconds >= 0),
  festival_at   timestamptz,
  updated_at    timestamptz not null default now()
);

create table bonds (
  player_id     uuid not null references players(id) on delete cascade,
  dino          text not null check (dino in ('trex', 'triceratops', 'apatosaurus', 'stegosaurus')),
  affection     real not null check (affection >= 0 and affection <= 5),
  registered_at timestamptz,
  updated_at    timestamptz not null default now(),
  primary key (player_id, dino)
);

create table scores (
  id          bigserial primary key,
  player_id   uuid not null references players(id) on delete cascade,
  ip_hash     text not null,
  nickname    text not null check (char_length(nickname) between 1 and 12),
  seconds     integer not null check (seconds between 60 and 36000),
  created_at  timestamptz not null default now()
);
create index scores_rank on scores (seconds, created_at);
create index scores_player_recent on scores (player_id, created_at desc);
create index scores_ip_recent on scores (ip_hash, created_at desc);

create table guestbook (
  id          bigserial primary key,
  player_id   uuid not null references players(id) on delete cascade,
  ip_hash     text not null,
  nickname    text not null check (char_length(nickname) between 1 and 12),
  message     text not null check (char_length(message) between 1 and 100),
  hidden      boolean not null default false,
  created_at  timestamptz not null default now()
);
create index guestbook_recent on guestbook (created_at desc) where not hidden;
create index guestbook_player_recent on guestbook (player_id, created_at desc);
create index guestbook_ip_recent on guestbook (ip_hash, created_at desc);
