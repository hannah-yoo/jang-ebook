# 장, 장, 장. — 이북 미리보기

유해나(에디터 H)의 인디 잡지 *장, 장, 장.* 제1–3권호를 브라우저에서 넘겨 읽는 이북 미리보기 사이트입니다.

- 주소: https://hannah-yoo.github.io/jang-ebook/
- 스토어: https://hannah-yoo.github.io/Editor-H/

## 구성

| 탭 | 쪽 이미지 | 쪽수 | 용량 |
| --- | --- | --- | --- |
| 1장 서랍장 | `pages/vol-1/01.jpg` – `13.jpg` | 13 | 9.88 MB |
| 2장 커피장 | `pages/vol-2/01.jpg` – `13.jpg` | 13 | 8.58 MB |
| 3장 옷장 | `pages/vol-3/01.jpg` – `13.jpg` | 13 | 10.26 MB |

원본 PDF 3종(133.51 MB · 29.41 MB · 43.34 MB)은 화질을 지키며 압축(27.91 MB · 16.85 MB · 20.60 MB)한 뒤,
180 DPI JPEG 쪽 이미지(2105×2977)로 변환해 올렸습니다. 배포 저장소에는 PDF 파일을 두지 않습니다.

### PDF 압축 메모

PyMuPDF의 이미지 재작성(`rewrite_images`, 임계 210 DPI → 목표 180 DPI, JPEG 품질 88)으로
과도하게 큰 사진만 다시 인코딩했습니다. 압축 전후 페이지를 같은 해상도로 렌더링해 비교했으며
눈에 띄는 화질 손상은 없습니다.

## 뷰어

- `index.html` · `styles.css` · `app.js` — 쪽 이미지를 자바스크립트 메모리에서 읽어 `<canvas>`에 직접 그립니다.
  `<img>` 태그·`<iframe>` PDF 임베드·PDF 링크는 쓰지 않으며, 외부 스크립트 라이브러리도 불러오지 않습니다.
- UI 폰트는 본고딕(Noto Sans KR) 하나만 씁니다. 영문은 `font-kerning` · `font-feature-settings` · `font-optical-sizing`으로 광학 커닝을 적용했습니다.
- 기능: 1장 서랍장 · 2장 커피장 · 3장 옷장 탭 전환, 캔버스 좌우 화살표·이전/다음 버튼, 키보드(←/→, PageUp/PageDown, Home/End),
  터치 스와이프·좌우 탭·핀치 확대, 쪽 번호 표시와 점프 이동, 확대/축소/맞춤 보기(0), 왼쪽 여백의 에디터 H 스토어 링크,
  주소 해시(`#/권호/쪽`)로 위치 기억.
- 레이아웃: 세로 판형(A4) 쪽이 화면 세로를 거의 꽉 채웁니다. 위아래 바 없이 타이틀·권호·스토어는 왼쪽 여백에,
  쪽 표시·확대는 오른쪽 여백에 둡니다. 좁은 화면에서는 위아래 얇은 한 줄(권호 탭 / `‹ 1 / 13 ›`)로 줄입니다.

## 복제 방지 (브라우저 차원의 억제)

정적 사이트이므로 쪽 이미지 파일 자체는 서버에 존재하지만, 화면에서의 저장·캡처를 최대한 막습니다.

- UI에 다운로드 버튼이나 파일 직접 링크를 두지 않습니다.
- 모든 쪽은 `<canvas>`로 그리고 그 위에 투명 보호 오버레이를 둡니다.
  `-webkit-touch-callout: none`, `user-select: none`, `dragstart` 차단으로 길게 누르기·드래그·이미지 저장 메뉴를 막습니다.
- `contextmenu` 차단, `Ctrl/Cmd+S·P·U·C`, `Ctrl/Cmd+Shift+I·C·S·J`, `F12`, `PrintScreen` 단축키를 차단합니다.
- `@media print { body { display: none !important; } }` — 인쇄·PDF로 저장 시 백지가 나옵니다.
- 창이 비활성화(`blur`, `visibilitychange`)되면 캔버스 픽셀을 비우고 가림막을 띄웁니다.
- 화면 모서리와 쪽 위에 은은한 저작권 문구(`© 에디터 H · 무단 복제 및 배포 금지`)를 표시합니다.

## 배포

- GitHub Pages(`main` 브랜치 `/` 루트)로 배포합니다. `.nojekyll` 포함.
- 로컬 확인: 저장소 루트에서 `python3 -m http.server 8000` 후 http://localhost:8000

## 라이선스

MIT — `LICENSE` 참고. 잡지의 글과 사진 저작권은 유해나(에디터 H)에게 있습니다.
