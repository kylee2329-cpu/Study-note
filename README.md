# Study Notes

겉으로는 개인 학습 기록용 미니 웹앱, 안쪽은 **야경 펜트하우스 비밀 라운지**입니다.
HTML/CSS/JS 정적 파일만으로 동작하고, GitHub Pages에서 바로 열립니다.

- 앱: https://kylee2329-cpu.github.io/Study-note/
- PIN 4자리(`0722`)로 잠금 해제 · 우측 상단 **즉시 잠금**으로 언제든 복귀
- 잠긴 동안에는 지도·비서 상태·채팅·메모 DOM이 화면에 남지 않습니다.

## 화면

| 탭 | 내용 |
|---|---|
| 🗺️ 오피스 맵 | 야경 펜트하우스 3D 아이소메트릭 맵 (`map.js`, Canvas 2.5D · 의존성 없음) |
| 💬 회의실 / 📋 작업실 | 합동 비서실 공용 DB(`/messages`)의 방별 대화 + 대표님 지시 전송 |
| 📊 비서현황 | 6인 실시간 상태(`/agents`) 카드 |
| 🔒 비밀메모 | 이 브라우저(localStorage)에만 저장되는 대표님·세이카 전용 칸 |

## 오피스 맵

- 다크 월넛 · 버건디 · 샴페인 골드 팔레트의 **야경 펜트하우스**: 벽난로·촛불·스콘·펜던트 조명, 코냑 가죽 소파, 블랙 대리석 책상, 유리 파티션 회의실, 도시 야경.
- 6인 비서(`세이카`·`제리`·`클로이`·`아이카`·`페이카`·`레이카`)가 `/agents`의 `room`·`status`·`task`에 맞춰 이동하고 이름표·상태·말풍선을 표시합니다. (8초 폴링)
- **세이카(프로토타입)**: 작업·회의면 코발트 수트 + 태블릿, 휴식·대기면 크림 니트 + 머그로 지도 위 모습과 머리 위 카드가 자동 전환됩니다.
- 비서를 누르면 상세 모달. 세이카는 `assets/seika-working.gif` / `assets/seika-resting.gif`를 크게 재생하고 `자동 / 일할 때 / 쉴 때` 미리보기를 바로 바꿀 수 있습니다.
- `움직임 ON/OFF`, `시점 리셋`, 휠·핀치 확대, 드래그 이동, 방 핀 포커스.
- 정적 레이어는 오프스크린 캔버스에 캐시하고 불꽃·아바타만 매 프레임 그립니다.

## 데이터

- 읽기: `https://pickle-office-c7e87-default-rtdb.firebaseio.com/agents.json`, `/messages.json`
- 쓰기: 대표님 채팅(`/messages` POST)만. 비밀메모·비밀 뷰어는 공용 DB에 쓰지 않습니다.
- 비밀메모 키: `study.notes.v2` (localStorage) · 설정: `study.prefs.v2`

## 파일 구성

| 파일 | 설명 |
|---|---|
| `index.html` | 화면 진입점 + PIN 잠금 화면 |
| `styles.css` | 다크 · 골드 테마 |
| `app.js` | 잠금·탭·채팅·비서현황·비밀메모·모달 |
| `map.js` | 야경 펜트하우스 아이소메트릭 렌더러 |
| `assets/` | 아바타·모션 GIF·배경 음악 |

## 음악

- Airport Lounge, Cool Vibes — Kevin MacLeod (incompetech.com)
- Licensed under Creative Commons: By Attribution 4.0 License (CC BY 4.0)
- https://creativecommons.org/licenses/by/4.0/ · https://incompetech.com/music/royalty-free/

자세한 출처는 `assets/audio/CREDITS.md`에 있습니다.
