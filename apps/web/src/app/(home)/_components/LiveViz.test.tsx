import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { PipelineEvent } from '@newpick/shared';
import PipelineViz, { SECTIONS, dotsFor, flowSeconds } from './LiveViz';

afterEach(cleanup);

const event = (id: string, outlets: number): PipelineEvent => ({
	id,
	category: '세계',
	at: new Date().toISOString(),
	outlets,
	articles: [
		{
			link: `${id}-0`,
			title: `${id} 사건의 아주 긴 대표 기사 제목입니다 정말로 길어서 잘립니다`,
			source: '연합',
			at: new Date().toISOString(),
		},
	],
});
/** PC 그림 (휴대폰 그림은 분야 → 뉴픽까지만) */
const desktop = (container: HTMLElement) => container.querySelectorAll('svg')[0];

describe('수집하는 모습 (파이프라인)', () => {
	it('분야마다 기사 수만큼 점이 흐른다: 가장 많은 분야가 5개, 적어도 1개. 수집 중에는 더 빠르게', () => {
		expect(dotsFor(27, 27)).toBe(5);
		expect(dotsFor(15, 27)).toBe(3);
		expect(dotsFor(0, 27)).toBe(1);
		expect(flowSeconds(true)).toBeLessThan(flowSeconds(false));
	});

	it('1 수집(새 기사 수) → 2 분류(6개 분야 이름 · 수) → 3 뉴스(여러 곳이 다룬 사건 5개까지, 카드 · n곳 배지)', () => {
		const counts = [15, 27, 20, 17, 26, 15];
		const { container } = render(
			<PipelineViz
				counts={counts}
				events={[event('a', 6), event('b', 5), event('c', 3), event('d', 3), event('e', 2), event('one', 1)]}
				running={false}
			/>,
		);
		const svg = desktop(container);
		expect([...svg.querySelectorAll('[data-section]')].map((g) => g.textContent)).toEqual(
			SECTIONS.map((name, i) => `${name}${counts[i]}`),
		);
		expect([...svg.querySelectorAll('[data-stage]')].map((g) => g.textContent)).toEqual([
			'1수집',
			'2분류6개 분야',
			'3뉴스사건 5개',
		]);
		expect(svg.querySelector('[data-source]')?.textContent).toBe('네이버 뉴스120건이번에 모은 새 기사');
		const events = [...svg.querySelectorAll('[data-event]')];
		expect(events.map((g) => g.getAttribute('data-event'))).toEqual(['a', 'b', 'c', 'd', 'e']);
		expect(events[0].textContent).toContain('6곳');
		expect(events[0].textContent).toContain('…');
		// 경제(27)는 점 5개, 정치(15)는 3개
		expect(svg.querySelectorAll('[data-section="경제"] .np-flow-dot')).toHaveLength(5);
		expect(svg.querySelectorAll('[data-section="정치"] .np-flow-dot')).toHaveLength(3);
		expect(svg.querySelector('animateMotion')?.getAttribute('dur')).toBe(`${flowSeconds(false)}s`);
	});

	it('수집 중이면 점이 빨리 흐른다', () => {
		const { container } = render(<PipelineViz counts={[1, 1, 1, 1, 1, 1]} events={[]} running />);
		expect(container.querySelector('animateMotion')?.getAttribute('dur')).toBe(`${flowSeconds(true)}s`);
	});
});
