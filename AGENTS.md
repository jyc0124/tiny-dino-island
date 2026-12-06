# 프로젝트 규칙 (Claude · Codex · Gemini 공통)

이 파일이 모든 에이전트의 단일 규칙 출처다. CLAUDE.md 는 `@AGENTS.md` 한 줄로 이 파일을 읽는다.

## 유형과 모듈
- 유형: **3D 월드** (three.js + Rapier 물리)
- 모듈 상태 — **켠 모듈 규칙만 지키고, 꺼진 모듈의 리소스(버킷·큐·Durable Object·스트림·서명 URL 등)는 만들지 않는다.**

| 모듈 | 상태 |
|---|---|
| DB | on |
| 3D 에셋 | on |
| 실시간 | off |
| 업로드 | off |
| 영상 | off |
| 비공개 미디어 | off |

## 인프라
- Cloudflare **Worker 1개**: 화면 정적 파일(`dist`, assets binding) + `/api/*` (`worker/index.ts`). 별도 Pages 프로젝트나 두 번째 Worker를 만들지 않는다.
- placement region: `aws:ap-southeast-1` (`wrangler.jsonc`).
- DB: **Neon**(region `aws-ap-southeast-1`) + **Hyperdrive** (binding `HYPERDRIVE`). Worker에서는 `env.HYPERDRIVE.connectionString` 으로만 연결한다.

## 비밀값
- 비밀값은 **`wrangler secret put`(배포)** 과 **`.dev.vars`(로컬)** 에만 둔다.
- `wrangler.jsonc`, 소스 코드, `VITE_*` 환경 변수, Git, 채팅에 비밀값을 쓰지 않는다. 예시는 `.dev.vars.example` 에 자리표시자로만.

## 빌드·캐시·에셋 주소
- 빌드 파일은 **해시 이름**(`dist/assets/*`) + `Cache-Control: public, max-age=31536000, immutable` (`public/_headers`).
- 에셋 주소는 **`mediaUrl()` 함수 하나**(`src/lib/media.ts`)로만 만든다. 경로 문자열을 직접 조합하지 않는다.

## 3D 에셋
- 모델은 **GLB**, 메시 압축 **Meshopt 또는 Draco**, 텍스처 **KTX2**. 로더는 `src/lib/loaders.ts` 의 `createGltfLoader()` 를 쓴다.
- **첫 화면 다운로드 합계 10MB 이내.** 그 밖의 에셋은 지연 로드.
- **품질 3단계**(`low`·`medium`·`high`, `src/lib/quality.ts`)를 유지한다.
- 목표 프레임: **모바일 30fps · 데스크톱 60fps.**
- 글자는 **Pretendard**.

## 화면
- 렌더러는 `three/webgpu` 의 **WebGPURenderer**. WebGPU가 없으면 WebGL2 백엔드로 자동 전환, `?renderer=webgl` 이면 WebGL2 강제 (`src/render/renderer.ts`).
- 셰이더를 직접 쓸 때는 GLSL 대신 TSL(노드)로 써서 두 백엔드에서 모두 동작하게 한다.
- 화풍은 **반실사**(PRD §5-1): 하늘·환경광·톤매핑·후처리로 빛을 사실적으로. 무거운 효과(후처리·풀밭)는 품질 단계로 끄고 켤 수 있게 하고, 낮음 품질에서는 끈다.

## 물리 (Rapier)
- 대상별 방식은 PRD.md §6 표를 따른다: 지형=높이맵, 주인공=캐릭터 컨트롤러, 던지는 물체=강체+CCD, 문=관절, 감지 구역=센서.
- 물리는 고정 간격(1/60초)으로 돌리고, 화면 프레임 제한(30/60fps)과 분리한다.

## API
- 모든 `/api` 입력은 서버에서 검사한다(형식·길이·범위). 실패는 400과 이유.
- 랭킹·방명록은 한 사람(익명 ID + IP 해시)당 횟수를 제한한다. 제한은 DB로 센다.
- DB 표는 `migrations/NNNN_이름.sql` 로만 바꾼다.

## 데이터
- 위치·속도·입력·애니메이션 같은 **순간 상태는 DB에 쓰지 않는다.** DB에는 계정·진행도·설정처럼 오래 남는 상태만 저장한다.

## 작업 방식
- 기획: PRD.md. 기능 하나마다 빌드 → `npm run preview`(wrangler dev)에서 조작·충돌·저장 확인 → 커밋.
- 비밀번호·연결 문자열은 파일과 커밋에 넣지 않는다.
- 원본 에셋은 `assets-src/`(출처는 CREDITS.md), 게임용은 Meshopt 압축본을 `src/assets/` 에 두고 import 해서 해시 이름으로 빌드한다.

## 명령
- `npm run dev` — Vite 개발 서버(화면만)
- `npm run build` — 타입 검사(화면·Worker) + 빌드
- `npm run preview` — 빌드 후 `.dev.vars` 를 환경 변수로 읽어 `wrangler dev`(Worker + 정적 파일 + Neon 직접 연결)
- `npm run deploy` — 빌드 후 배포
