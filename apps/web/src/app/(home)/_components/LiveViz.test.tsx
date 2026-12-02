import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { PipelineEvent } from '@newpick/shared';
import PipelineViz, { BUCKETS, SECTIONS, activity, ago, dotsFor, flowSeconds, tickerItems } from './LiveViz';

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
				now={Date.now()}
				hourly={[]}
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
		const { container } = render(
			<PipelineViz counts={[1, 1, 1, 1, 1, 1]} events={[]} running now={Date.now()} hourly={[]} />,
		);
		expect(container.querySelector('animateMotion')?.getAttribute('dur')).toBe(`${flowSeconds(true)}s`);
	});

	it('휴대폰: 시각은 방금 · n분 전 · n시간 전, 자막은 사건들의 기사를 새것부터 (같은 링크는 한 번)', () => {
		const now = Date.parse('2026-12-02T03:00:00Z');
		const at = (m: number) => new Date(now - m * 60_000).toISOString();
		expect([ago(at(0), now), ago(at(12), now), ago(at(130), now)]).toEqual(['방금', '12분 전', '2시간 전']);
		const e = (id: string, minutes: number[]): PipelineEvent => ({
			id,
			category: '경제',
			at: at(minutes[0]),
			outlets: minutes.length,
			articles: minutes.map((m, k) => ({ link: `${id}-${k}`, title: `${id}${k}`, source: '연합', at: at(m) })),
		});
		const items = tickerItems([e('a', [5, 40]), e('b', [1, 20]), { ...e('a', [5]), id: 'dup' }]);
		expect(items.map((i) => [i.link, i.category])).toEqual([
			['b-0', '경제'],
			['a-0', '경제'],
			['b-1', '경제'],
			['a-1', '경제'],
		]);
	});

	it('휴대폰 수집 흐름: 정시에 맞춘 한 시간 칸 24개 (마지막이 지금이 든 시간), 칸마다 시작 시각 · 분야별 수 · 합. 모자라면 앞을 빈 칸으로', () => {
		const now = Date.parse('2026-12-02T03:04:00Z');
		const hourly = Array.from({ length: 24 }, (_, i) => ({ 정치: i, 경제: 1 }));
		const bars = activity(hourly, now);
		expect(bars).toHaveLength(BUCKETS);
		expect(new Date(bars[BUCKETS - 1].start).toISOString()).toBe('2026-12-02T03:00:00.000Z');
		expect(new Date(bars[0].start).toISOString()).toBe('2026-12-01T04:00:00.000Z');
		expect(bars.map((bar) => bar.count)).toEqual(hourly.map((_, i) => i + 1));
		// 분야별(SECTIONS 순서, 그 밖은 맨 끝), 모자라면 앞을 빈 칸으로
		const short = activity([{ 정치: 5 }, { IT: 2, 연예: 3 }], now);
		expect(short.slice(-2).map((bar) => bar.parts)).toEqual([
			[5, 0, 0, 0, 0, 0, 0],
			[0, 0, 0, 0, 0, 2, 3],
		]);
		expect(short.slice(0, -2).every((bar) => bar.count === 0)).toBe(true);
	});

	it('휴대폰: NOW 카드(분야 · 언론사 · 언제 · 제목, 몇 번째인지)와 보도 흐름 막대 · 분야별 수, 사건 목록은 없다', () => {
		const now = Date.now();
		const fresh = { ...event('new', 4), at: new Date(now - 5 * 60_000).toISOString() };
		fresh.articles = [{ ...fresh.articles[0], at: fresh.at }];
		const { container } = render(
			<PipelineViz
				counts={[1, 2, 3, 4, 5, 6]}
				events={[fresh]}
				running={false}
				now={now}
				hourly={Array.from({ length: 24 }, () => ({ 정치: 1, 세계: 2 }))}
			/>,
		);
		const mobile = container.querySelector('[role="group"]')!;
		expect(mobile.querySelector('[data-ticker]')?.textContent).toBe(
			`NOW세계연합 · 5분 전1 / 1${fresh.articles[0].title}`,
		);
		expect(mobile.querySelectorAll('[data-bar]')).toHaveLength(BUCKETS);
		// 시각 글자는 막대 칸의 경계에, 3시간 간격 (지금 칸에는 '지금')
		const ticks = [...mobile.querySelectorAll('[data-tick]')].map((t) => t.getAttribute('data-tick')!);
		expect(ticks.length).toBeGreaterThanOrEqual(6);
		const minutes = ticks.map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)));
		expect(minutes.slice(1).map((m, i) => (m - minutes[i] + 1440) % 1440)).toEqual(ticks.slice(1).map(() => 180));
		expect([...mobile.querySelectorAll('[data-section]')].map((li) => li.textContent)).toEqual(
			SECTIONS.map((name, i) => `${name}${i + 1}`),
		);
		expect(mobile.querySelector('[data-event]')).toBeNull();
	});
});
