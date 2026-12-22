/**
 * Windows 「애니메이션 효과」를 끈 PC 에서 휠이 뚝뚝 끊겨 보이지 않게 한다.
 *
 * 그 설정이 꺼져 있으면 브라우저가 휠 한 칸(약 100px)을 한 번에 건너뛴다. 회사 PC·원격 접속처럼 본인이 고르지 않았는데 꺼져 있는 곳이 많다.
 * 같은 거리를 0.2초 안팎으로 나누어 움직이기만 한다 — 움직이는 거리는 그대로이고 저절로 더 미끄러지지 않는다.
 * 설정이 켜져 있으면(대부분의 방문자) 브라우저가 알아서 하므로 아무것도 달지 않는다. 휴대폰·터치패드도 건드리지 않는다.
 */
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const mouse = window.matchMedia('(hover: hover) and (pointer: fine)');

/** 남은 거리가 줄어드는 빠르기(ms) — 클수록 천천히 멈춘다 */
const EASE_MS = 45;
let pos = 0;
let target = 0;
let last = 0;
let frame = 0;

function stop(): void {
  cancelAnimationFrame(frame);
  frame = 0;
}

function step(now: number): void {
  // 목차 링크·스크롤 막대처럼 다른 것이 화면을 옮겼으면 그쪽을 따른다
  if (Math.abs(window.scrollY - pos) > 2) return stop();
  const dt = Math.min(50, Math.max(1, now - last));
  last = now;
  pos += (target - pos) * (1 - Math.exp(-dt / EASE_MS));
  if (Math.abs(target - pos) < 0.5) pos = target;
  window.scrollTo({ top: pos, behavior: 'instant' });
  if (pos === target) stop();
  else frame = requestAnimationFrame(step);
}

/** 마우스 밑에 따로 스크롤되는 칸(목차·상세필터 등)이 있고 그쪽으로 더 내릴 수 있는지 */
function innerScrolls(from: EventTarget | null, dy: number): boolean {
  for (let el = from instanceof Element ? from : null; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    if (el.scrollHeight <= el.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
    if (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true;
  }
  return false;
}

function onWheel(e: WheelEvent): void {
  // 확대(Ctrl)·가로(Shift)·터치패드(잘게 나뉜 값)는 브라우저에 맡긴다. 마우스 휠은 한 칸이 120 단위로 온다
  const notch = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY ?? 0;
  if (e.defaultPrevented || !e.cancelable || e.ctrlKey || e.shiftKey || e.deltaX || !e.deltaY || e.deltaMode !== 0 || !notch || notch % 120) return;
  if (innerScrolls(e.target, e.deltaY)) return;
  e.preventDefault();
  if (!frame) pos = target = window.scrollY;
  const max = document.documentElement.scrollHeight - window.innerHeight;
  target = Math.max(0, Math.min(max, target + e.deltaY));
  if (frame || target === pos) return;
  last = performance.now();
  frame = requestAnimationFrame(step);
}

function setup(): void {
  window.removeEventListener('wheel', onWheel);
  stop();
  if (reduced.matches && mouse.matches) window.addEventListener('wheel', onWheel, { passive: false });
}
setup();
// 보는 중에 Windows 설정을 바꿔도 바로 맞춘다
reduced.addEventListener('change', setup);
mouse.addEventListener('change', setup);
// 키보드·스크롤 막대를 쓰면 바로 넘겨준다
window.addEventListener('keydown', stop);
window.addEventListener('mousedown', stop);
