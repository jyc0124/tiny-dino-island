-- 축제가 열린 순간의 서버 기록 플레이 시간(랭킹은 이 값을 쓴다 — 화면이 보낸 시간을 믿지 않음)
alter table players add column festival_seconds integer check (festival_seconds between 0 and 36000);
