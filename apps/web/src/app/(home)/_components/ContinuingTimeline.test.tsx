import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ContinuingTimeline, { type TimelineStory } from './ContinuingTimeline';

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.useRealTimers();
});

const story = (key: string): TimelineStory => ({
	key,
	topic: [key],
	category: '정치',
	days: '2일째',
	steps: [
		{ key: `${key}-1`, href: `/a/${key}1`, date: '10월 27일', recent: false, heading: `${key} 처음`, reason: '' },
		{ key: `${key}-2`, href: `/a/${key}2`, date: '10월 28일', recent: true, heading: `${key} 최근`, reason: '새 것' },
	],
});

describe('휴대폰 이어지는 소식: 스크롤에 따라 접고 펼치기', () => {
	it('처음엔 모두 접혀 있고, 화면 60% 높이 선이 지나가는 사건 하나만 펼친다 (접힌 지난 소식은 읽히지 않게, 날짜 옆에 지난 소식 수). 다른 사건이 걸리면 앞 사건을 다 접은 뒤(0.3초) 펼치고, 목록을 다 지나가거나 아직 닿지 않으면 모두 접힌다', () => {
		vi.useFakeTimers();
		const wait = (ms: number) =>
			act(() => {
				vi.advanceTimersByTime(ms);
			});
		// 화면 높이 800 → 선은 480. 사건마다 150씩: a 300~450, b 450~600, c 600~750
		vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
		const tops: Record<string, number> = { a: 300, b: 450, c: 600 };
		vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
			const top = tops[this.querySelector('[data-topic]')?.textContent?.slice(1) ?? ''] ?? 0;
			return { top, bottom: top + 150, height: 150, left: 0, right: 0, width: 0, x: 0, y: top } as DOMRect;
		});
		const { container } = render(<ContinuingTimeline stories={[story('a'), story('b'), story('c')]} />);
		const open = () => [...container.querySelectorAll('[data-continuing]')].map((li) => li.getAttribute('data-open'));
		// 처음엔 모두 접혀 있다가, 선이 지나가는 b가 바로 펼쳐진다 (접을 것이 없으니 기다리지 않음)
		wait(0);
		expect(open()).toEqual(['false', 'true', 'false']);
		const c = container.querySelectorAll('[data-continuing]')[2];
		expect(c.querySelector('ol > li')?.getAttribute('aria-hidden')).toBe('true');
		expect(c.querySelector('ol > li:last-child')?.textContent).toContain('지난 소식 1개');

		// 프레임은 테스트가 한 번씩 넘긴다 (스크롤 → 다음 프레임에 고름). 스크롤 위치로 방향을 안다
		let queue: FrameRequestCallback[] = [];
		vi.spyOn(window, 'requestAnimationFrame').mockImplementation((fn) => {
			queue.push(fn);
			return queue.length;
		});
		vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
		let y = 1000;
		vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => y);
		/** 스크롤해 사건 위치가 바뀜 (선은 화면 60% = 480) */
		const scroll = (dy: number, next: Record<string, number>) =>
			act(() => {
				y += dy;
				Object.assign(tops, next);
				window.dispatchEvent(new Event('scroll'));
				const frame = queue;
				queue = [];
				frame.forEach((fn) => fn(0));
			});

		// 더 내려 c가 선에 닿으면 b를 먼저 접고, 다 접힌 뒤 c를 펼친다
		scroll(200, { a: 100, b: 250, c: 400 });
		expect(open()).toEqual(['false', 'false', 'false']);
		wait(299);
		expect(open()).toEqual(['false', 'false', 'false']);
		wait(1);
		expect(open()).toEqual(['false', 'false', 'true']);
		// 목록을 다 지나가면 마지막 사건도 접힌다
		scroll(300, { a: -200, b: -50, c: 100 });
		expect(open()).toEqual(['false', 'false', 'false']);
		// 다시 올라와 a에 선이 걸리면 a만 펼친다
		scroll(-500, { a: 400, b: 550, c: 700 });
		wait(300);
		expect(open()).toEqual(['true', 'false', 'false']);
		// 목록이 선보다 아래로 내려가면(처음처럼) 모두 접힌다
		scroll(-200, { a: 600, b: 750, c: 900 });
		expect(open()).toEqual(['false', 'false', 'false']);
	});
});
