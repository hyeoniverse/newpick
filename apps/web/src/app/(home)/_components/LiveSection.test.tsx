import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PipelineEvent, PipelineLive, PipelineRun } from '@newpick/shared';
import LiveSection, { bandStatus, crawlProgress, sectionCounts } from './LiveSection';

const live = vi.fn<() => Promise<PipelineLive>>();
vi.mock('@/api/edition', () => ({ fetchPipelineLive: () => live() }));
afterEach(cleanup);

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
/** 사건 (기사 n건, n곳) */
const event = (id: string, n: number): PipelineEvent => ({
	id,
	category: '정치',
	at: minutesAgo(5),
	outlets: n,
	articles: Array.from({ length: n }, (_, i) => ({
		link: `${id}-${i}`,
		title: `${id} 기사 ${i}`,
		source: `언론사${i}`,
		at: minutesAgo(5 + i),
	})),
});
const crawl = (over: Partial<PipelineRun> = {}): PipelineRun => ({
	kind: 'crawl',
	status: 'done',
	startedAt: '2026-11-24T01:00:00.000Z',
	finishedAt: '2026-11-24T01:03:00.000Z',
	steps: [],
	categories: [],
	...over,
});
const liveWith = (
	events: PipelineEvent[],
	run: PipelineRun | null = crawl(),
	today = 120,
	arrivals: PipelineLive['arrivals'] = [],
): PipelineLive => ({
	events,
	today,
	hourly: [],
	arrivals,
	crawl: run,
	next: { crawl: null },
});

const renderIt = (client = new QueryClient()) =>
	render(
		<QueryClientProvider client={client}>
			<LiveSection />
		</QueryClientProvider>,
	);

describe('실시간 뉴스 띠: 상태 · 막대', () => {
	const at = (hhmm: string) => Date.parse(`2026-11-24T${hhmm}:00+09:00`);
	const steps = (fetch: [number, number], rest: 'waiting' | 'done' = 'waiting'): PipelineRun['steps'] => [
		{ key: 'fetch', label: '', state: fetch[0] === fetch[1] ? 'done' : 'running', count: 10, progress: fetch },
		{ key: 'classify', label: '', state: rest },
		{ key: 'cluster', label: '', state: rest },
		{ key: 'breaking', label: '', state: rest },
	];

	it('수집 진행: 모으기 60% · 분야 나누기 30% · 묶기 · 속보 판정 5%씩', () => {
		expect(crawlProgress(crawl({ steps: steps([3, 6]) }))).toBeCloseTo(0.3);
		expect(crawlProgress(crawl({ steps: steps([6, 6], 'done') }))).toBe(1);
	});

	it('수집 사이: 오늘 모은 기사 · 다음 수집까지 남은 분, 진행은 지난 수집부터 다음 수집까지 지난 만큼', () => {
		const live = {
			...liveWith([]),
			crawl: crawl({ finishedAt: new Date(at('10:00')).toISOString() }),
			next: { crawl: new Date(at('11:00')).toISOString() },
			today: 1284,
		};
		expect(bandStatus(live, at('10:37'))).toEqual({
			stats: [
				{ label: '오늘 모은 기사', value: '1,284건' },
				{ label: '다음 수집', value: '23분 뒤' },
			],
			progress: 37 / 60,
		});
		// 예약이 꺼져 있으면(로컬 등) 마지막 수집 시각
		expect(bandStatus({ ...live, next: { crawl: null } }, at('10:37')).stats[1]).toEqual({
			label: '마지막 수집',
			value: '10:00',
		});
	});

	it('수집 중: 수집 진행 n/6 분야 · 이번에 들어온 기사', () => {
		const running = { ...liveWith([]), crawl: crawl({ status: 'running', finishedAt: null, steps: steps([3, 6]) }) };
		expect(bandStatus(running, at('10:37'))).toEqual({
			stats: [
				{ label: '수집 진행', value: '3/6 분야' },
				{ label: '이번에 들어온 기사', value: '10건' },
			],
			progress: 0.3,
		});
	});
});

describe('홈 실시간 뉴스 (수집 파이프라인)', () => {
	const arrival = (n: number, category: string) => ({
		title: `들어온 기사 ${n}`,
		link: `in-${n}`,
		source: 'KBS',
		category,
		at: minutesAgo(0),
	});

	it('분야별 기사 수: 수집 중이면 이번에 들어온 기사로, 아니면 마지막 수집으로 (정치 · 경제 · 사회 · 생활 · 세계 · IT 순)', () => {
		const done = crawl({
			categories: [
				{ name: '경제', count: 27 },
				{ name: 'IT', count: 3 },
			],
		});
		expect(sectionCounts(liveWith([], done))).toEqual([0, 27, 0, 0, 0, 3]);
		const running = crawl({ status: 'running', finishedAt: null, categories: [{ name: '경제', count: 27 }] });
		expect(
			sectionCounts(liveWith([], running, 0, [arrival(1, '정치'), arrival(2, '정치'), arrival(3, '세계')])),
		).toEqual([2, 0, 0, 0, 1, 0]);
	});

	it('LIVE · 큰 제목 · 한 줄 설명, 오른쪽 숫자 둘, 그 아래 그림 (사건 제목을 누르면 원문)', async () => {
		live.mockResolvedValueOnce(liveWith([event('a', 6), event('b', 3)]));
		renderIt();
		expect(await screen.findByRole('heading', { name: '실시간 뉴스' })).toBeTruthy();
		expect(screen.getByText('LIVE')).toBeTruthy();
		expect(screen.getByText('매시 네이버 뉴스에서 기사를 모아 같은 사건끼리 묶어요.')).toBeTruthy();
		expect(screen.getByText('오늘 모은 기사')).toBeTruthy();
		expect(screen.getByText('120건')).toBeTruthy();
		expect(screen.getByText('10:03')).toBeTruthy();
		const links = screen.getAllByRole('link', { name: /a 기사 0/ });
		expect(links[0].getAttribute('href')).toBe('a-0');
		expect(links[0].getAttribute('target')).toBe('_blank');
		expect(screen.getAllByRole('img', { name: /뉴스가 되는 그림/ }).length).toBeGreaterThan(0);
	});

	it('수집 중이면 설명 · 숫자가 수집 진행으로', async () => {
		live.mockResolvedValueOnce(
			liveWith(
				[event('a', 2)],
				crawl({
					status: 'running',
					finishedAt: null,
					steps: [{ key: 'fetch', label: '기사 모으기', state: 'running', count: 42, progress: [3, 6] }],
				}),
			),
		);
		renderIt();
		expect(await screen.findByText('지금 네이버 뉴스에서 기사를 모으고 있어요.')).toBeTruthy();
		expect(screen.getByText('3/6 분야')).toBeTruthy();
		expect(screen.getByText('42건')).toBeTruthy();
	});

	it('아직 기사가 없으면 그리지 않는다', async () => {
		live.mockResolvedValueOnce(liveWith([], null, 0));
		const { container } = renderIt();
		await new Promise((r) => setTimeout(r, 0));
		expect(container.textContent).toBe('');
	});
});
