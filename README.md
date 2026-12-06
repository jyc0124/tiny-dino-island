# Tiny Dino Island 🦖

작은 섬을 돌아다니며 공룡 네 마리와 친구가 되는 3D 오픈월드 웹 게임.
먹이를 주고 쓰다듬어 친해지고, 단짝이 되면 공을 던져 물어오기를 하고, 네 마리 모두 친구가 되면 밤하늘에 불꽃이 터지는 섬 축제가 열립니다.

**플레이:** https://tiny-dino-island.jyc0124.workers.dev

## 조작
| 키 | 동작 |
|---|---|
| WASD · Shift · Space | 이동 · 달리기 · 점프 |
| 드래그 | 카메라 |
| E | 쓰다듬기 · 먹이 주기 · 게시판 |
| F | 휘파람(친구 최대 2마리가 따라옴) |
| 클릭 길게 | 공 던지기(오래 누를수록 멀리) |
| Tab | 도감 |

모바일은 화면 왼쪽 조이스틱과 오른쪽 버튼(📖 🎵 ⚾ 🤚 ⤒)을 씁니다.

## 기술
- **화면:** three.js r187 `WebGPURenderer`. WebGPU가 없으면 WebGL2로 자동 전환되고, `?renderer=webgl`이면 WebGL2를 씁니다. 셰이더는 모두 TSL(노드)로 썼습니다.
- **물리:** Rapier(고정 1/60초 간격)
- **서버:** Cloudflare Worker 1개가 정적 파일과 `/api/*`를 함께 맡습니다.
- **DB:** Neon Postgres + Hyperdrive
- **에셋:** GLB(Meshopt), KTX2 텍스처, Pretendard 글꼴
- **품질:** 3단계(낮음·보통·높음). 모바일 30fps, 데스크톱 60fps가 목표입니다.

### 물리 방식
| 대상 | 방식 |
|---|---|
| 지형 | 높이맵(heightfield) 고정 콜라이더 |
| 주인공 | 키네마틱 바디 + 캐릭터 컨트롤러. 동역학 물체를 밀 수 있습니다(질량 70) |
| 공룡 | 키네마틱 캡슐 + 캐릭터 컨트롤러. 막히면 옆으로 비켜 돌아갑니다 |
| 공 | 동역학 강체 + CCD. 땅에서는 구름 저항이 있고, 들고 있는 동안에는 물리를 끕니다 |
| 오두막 문 | 회전 관절(0~110°) + 닫힘 모터 |
| 먹이·서식지·축제 광장 | 센서 |
| 섬 경계 | 고정 상자 링 |

### DB 표 (`migrations/`)
| 표 | 내용 |
|---|---|
| `players` | 익명 ID, 방문 수, 누적 플레이 시간, 축제 시각, 축제까지 걸린 시간 |
| `bonds` | 플레이어 × 공룡 친밀도(0~5), 도감 등록 시각 |
| `scores` | 랭킹: 닉네임, 시간(서버 기록), IP 해시 |
| `guestbook` | 방명록: 닉네임, 메시지, IP 해시 |

- 위치·속도·공처럼 순간적인 상태는 DB에 쓰지 않습니다.
- 모든 `/api` 입력은 서버에서 검사합니다. 잘못된 입력은 400과 이유를 돌려줍니다.
- 랭킹은 한 시간에 5번, 방명록은 하루에 3번까지 쓸 수 있습니다. 한 사람은 익명 ID 또는 IP 해시로 세고, 원본 IP는 저장하지 않습니다.

## 직접 실행
```bash
npm install
cp .dev.vars.example .dev.vars   # Neon 연결 문자열과 IP_SALT를 채운다
npm run db:migrate
npm run preview                  # 빌드 + wrangler dev
```
배포하려면 `wrangler.jsonc`의 Hyperdrive ID를 내 것으로 바꾸고, `wrangler secret put IP_SALT`를 실행한 다음 `npm run deploy`를 실행합니다.

## 에셋 출처
공룡과 주인공 모델은 Quaternius, 지형 텍스처는 Poly Haven 것으로, 모두 CC0입니다. 자세한 내용은 [assets-src/CREDITS.md](assets-src/CREDITS.md)에 있습니다.
