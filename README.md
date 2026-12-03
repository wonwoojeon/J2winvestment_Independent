# J2W Investment

빛의경제 투자 매매일지. 자산, 매매 기록, 시장 심리, 실행 복기를 관리하는 React 기반 비공개 투자 터미널입니다.

## 주요 기능

- 사용자별 일지 작성·수정·삭제와 공개 일지 검색
- 미국 주식·한국 주식·암호화폐의 일지 날짜 기준 가격 자동 조회
- 휴장일에는 직전 거래일 가격과 실제 기준 날짜 표시
- 계정의 기존 일지에서 최신 포트폴리오와 종목별 수량 자동 상속
- KRX 상장 종목을 회사명·6자리 코드로 검색하고 클릭해 선택하는 한국 주식 자동완성
- 긴 숫자도 넘치지 않는 수량·가격·평가액 분리형 입력 레이아웃
- 자산 합계 자동 계산, 시장 심리 지표, 체크리스트, 고밀도 시나리오 목록
- FRED·CNN·Yahoo Finance 실데이터와 ICE DXY(`DX-Y.NYB`), Wilder RSI(14) 사용
- 지표 조회 실패 시 무작위 추정치 대신 빈 값으로 표시하고 기존 수동 입력을 보존
- 지표별 출처·실제 기준일을 일지에 저장하고 직전 거래일·이전 발표 여부를 개별 표시
- 초록 포스퍼 색상의 반응형 터미널 UI와 모바일 저장 영역
- 재물·청지기·신앙 구절 60개를 랜덤 셔플한 무한 좌측 이동 성경 전광판
- 전광판 재생·일시정지, hover/focus 정지, reduced-motion 지원
- 시장분석·차트의 지연 로딩과 공통 라이브러리 번들 분리

## 기술 스택

- Vite, React, TypeScript
- Tailwind CSS, shadcn/ui
- Supabase Auth 및 데이터베이스
- Vercel Serverless Functions

## 실행

```bash
npm install
npm run dev
```

로컬 환경에는 `.env.local`에 다음 값이 필요합니다.

```text
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
FRED_API_KEY=
```

운영 환경 변수는 Vercel 프로젝트에서 관리합니다. `.env` 파일은 커밋하지 않습니다.

## 검증

```bash
npm run build
npx tsc -b
node --test --experimental-strip-types tests/api/*.test.ts
npx playwright install chromium
npm run test:visual
```

브라우저 테스트는 인증·일지·시세 응답을 격리된 테스트 데이터로 대체하며 실제 계정 데이터를 변경하지 않습니다.

## 시세 API

`GET /api/asset-price?symbol=AAPL&market=us&date=2026-11-27`

- `market`: `us`, `kr`, `crypto`
- 한국 주식 6자리 코드는 KOSPI를 우선 조회하고 결과가 없으면 KOSDAQ을 시도합니다.
- `BTC`와 `BTC-USD`를 모두 지원합니다.
- 응답의 `effectiveDate`가 `requestedDate`와 다르면 직전 거래일 가격입니다.
- 가격은 Yahoo Finance 차트 응답의 원시 일별 종가이며, 제공처 상태에 따라 지연되거나 실패할 수 있습니다.


## 한국 주식 검색 API

`GET /api/stock-search?q=삼성전자`

- 한국거래소 상장 종목 파일을 24시간 캐시합니다.
- 회사명 일부 또는 6자리 코드로 검색하고 최대 12개를 반환합니다.
- 결과는 회사명, 코드, `KOSPI`·`KOSDAQ`·`KONEX` 구분으로 구성됩니다.
- KRX의 `유가` 표기는 `KOSPI`로 정규화합니다.
