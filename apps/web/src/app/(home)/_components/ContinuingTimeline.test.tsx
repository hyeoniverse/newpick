import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ContinuingTimeline, { type TimelineStory } from './ContinuingTimeline';

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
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
	it('화면 가운데 선이 지나가는 사건만 펼치고 나머지는 가장 새 소식만 (접힌 지난 소식은 읽히지 않게, 날짜 옆에 지난 소식 수)', () => {
		// 화면 높이 800 → 선은 400. 사건마다 150씩: a 200~350, b 350~500, c 500~650
		vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
		const tops: Record<string, number> = { a: 200, b: 350, c: 500 };
		vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
			const top = tops[this.querySelector('[data-topic]')?.textContent?.slice(1) ?? ''] ?? 0;
			return { top, bottom: top + 150, height: 150, left: 0, right: 0, width: 0, x: 0, y: top } as DOMRect;
		});
		const { container } = render(<ContinuingTimeline stories={[story('a'), story('b'), story('c')]} />);
		const open = () => [...container.querySelectorAll('[data-continuing]')].map((li) => li.getAttribute('data-open'));
		expect(open()).toEqual(['false', 'true', 'false']);
		const a = container.querySelectorAll('[data-continuing]')[0];
		expect(a.querySelector('ol > li')?.getAttribute('aria-hidden')).toBe('true');
		expect(a.querySelector('ol > li:last-child')?.textContent).toContain('지난 소식 1개');

		// 더 내려 c가 선에 걸리면 c가 펼쳐지고 b는 접힌다
		Object.assign(tops, { a: -100, b: 50, c: 300 });
		vi.spyOn(window, 'requestAnimationFrame').mockImplementation((fn) => {
			fn(0);
			return 1;
		});
		act(() => {
			window.dispatchEvent(new Event('scroll'));
		});
		expect(open()).toEqual(['false', 'false', 'true']);
	});
});
