import { eventsOf, kstPublished } from './pipeline';
import { PipelineLiveService, hoursFrom } from './pipeline-live.service';

describe('실시간 기사 줄 (AI 호출 없음)', () => {
	const at = (hhmm: string) => new Date(`2026-11-24T${hhmm}:00+09:00`);

	it('네이버 보도 시각은 KST로 읽고, 못 읽으면 null', () => {
		expect(kstPublished('2026-11-24 10:12:33')?.toISOString()).toBe('2026-11-24T01:12:33.000Z');
		expect(kstPublished('2026-11-24 10:12')?.toISOString()).toBe('2026-11-24T01:12:00.000Z');
		expect(kstPublished('어제')).toBeNull();
		expect(kstPublished(undefined)).toBeNull();
	});

	const src = (link: string, title: string, source: string, hhmm: string, category = '세계') => ({
		title,
		link,
		source,
		category,
		at: at(hhmm),
		text: title,
	});

	it('사건으로 묶기: 제목이 비슷하거나 뜻(임베딩)이 비슷하면 한 사건, 가장 먼저 보도한 기사가 대표 · 같은 링크는 한 번', () => {
		const items = [
			src('a', '룰라 브라질 대선 결선 승리 4선 성공', '연합', '09:00'),
			src('b', '코스피 2% 급락 마감', 'KBS', '09:30', '경제'),
			src('c', '룰라, 브라질 대선 결선 승리…4선 성공', 'MBC', '10:00'),
			src('d', '남미 최대국 좌파 정권 재집권', 'SBS', '10:10'),
			src('a', '룰라 브라질 대선 결선 승리 4선 성공', '연합', '09:00'),
		];
		// d는 제목은 다르지만 뜻이 a와 같다
		const vectors = new Map([
			['a', [1, 0]],
			['c', [1, 0]],
			['d', [0.99, 0.1]],
			['b', [0, 1]],
		]);
		const events = eventsOf(items, vectors);
		expect(events.map((e) => [e.id, e.outlets, e.articles.map((x) => x.link), e.at])).toEqual([
			['a', 3, ['a', 'c', 'd'], at('10:10').toISOString()],
			['b', 1, ['b'], at('09:30').toISOString()],
		]);
		// 임베딩이 없으면 제목만으로
		expect(eventsOf(items).map((e) => e.articles.length)).toEqual([2, 1, 1]);
	});

	it('여러 곳이 다룬 사건이 먼저(언론사 많은 순 → 최근 순), 한 곳만 다룬 기사는 최근 순으로 따로 센다', () => {
		const items = [
			src('s1', '단독 기사 하나', 'A', '11:00'),
			src('s2', '전혀 다른 소식 둘', 'B', '11:30'),
			src('p1', '정부 예산안 국회 제출', 'A', '08:00'),
			src('p2', '정부 예산안 국회 제출…역대 최대', 'B', '08:10'),
		];
		const events = eventsOf(items, new Map(), { limit: 5, singles: 1 });
		expect(events.map((e) => e.id)).toEqual(['p1', 's2']);
	});
});

describe('PipelineLiveService', () => {
	const setup = (rows: unknown[] = []) => {
		const prisma = {
			pipelineSnapshot: {
				upsert: jest.fn().mockResolvedValue({}),
				findMany: jest.fn().mockResolvedValue(rows),
			},
		};
		const ai = { embed: jest.fn() };
		return { prisma, ai, service: new PipelineLiveService(prisma as never, ai as never) };
	};

	it('도는 동안 단계 · 분야를 바꾸고, 끝나면 기다리던 단계는 건너뜀 · 도는 단계는 끝냄으로 바꿔 DB에 남긴다', async () => {
		const { service, prisma } = setup();
		service.begin('crawl');
		service.step('crawl', 'fetch', { state: 'done', count: 12, progress: [6, 6] });
		service.step('crawl', 'classify', { state: 'running' });
		let live = await service.live();
		expect(live.crawl?.status).toBe('running');
		expect(live.crawl?.steps.map((s) => s.state)).toEqual(['done', 'running', 'waiting', 'waiting']);
		await service.finish('crawl', 'done');
		live = await service.live();
		expect(live.crawl?.steps.map((s) => s.state)).toEqual(['done', 'done', 'skipped', 'skipped']);
		expect(prisma.pipelineSnapshot.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { kind: 'crawl' } }));
		// 끝난 뒤에는 바꾸지 않는다
		service.step('crawl', 'fetch', { count: 99 });
		expect((await service.live()).crawl?.steps[0].count).toBe(12);
	});

	it('수집한 기사로 분야별 건수를 채운다 (많은 분야부터)', async () => {
		const { service } = setup();
		service.begin('crawl');
		service.describe('crawl', [{ category: ['정치'] }, { category: ['정치'] }, { category: ['경제'] }, {}]);
		expect((await service.live()).crawl?.categories).toEqual([
			{ name: '정치', count: 2 },
			{ name: '경제', count: 1 },
		]);
	});

	it('시간별 수는 센 뒤 시간이 넘어가면 넘어간 만큼 앞을 버리고 뒤를 비운다', () => {
		const counted = Array.from({ length: 24 }, (_, i) => ({ 정치: i + 1 }));
		const at = Date.parse('2026-11-24T01:50:00Z');
		expect(hoursFrom(counted, at, at + 5 * 60_000)).toEqual(counted);
		expect(hoursFrom(counted, at, at + 15 * 60_000)).toEqual([...counted.slice(1), {}]);
		expect(hoursFrom([], at, at)).toEqual(Array.from({ length: 24 }, () => ({})));
	});

	it('실시간 사건: 수집 중 들어온 기사가 저장된 기사와 함께 묶이고, 임베딩은 기사마다 한 번만 계산한다 (본문은 내보내지 않음)', async () => {
		const prisma = {
			pipelineSnapshot: { upsert: jest.fn().mockResolvedValue({}), findMany: jest.fn().mockResolvedValue([]) },
		};
		const crawled = {
			countBetween: jest.fn().mockResolvedValue(40),
			// 지금 시간 칸 정치 5건, 두 시간 전 칸 경제 7건 · 분야 없음 2건, 24시간 밖은 버림
			countByHour: jest.fn(async () => {
				const hour = Date.now() - (Date.now() % 3_600_000);
				return [
					{ _id: { hour, category: '정치' }, count: 5 },
					{ _id: { hour: hour - 2 * 3_600_000, category: '경제' }, count: 7 },
					{ _id: { hour: hour - 2 * 3_600_000, category: null }, count: 2 },
					{ _id: { hour: hour - 30 * 3_600_000, category: '정치' }, count: 9 },
				];
			}),
			findRecentForFeed: jest.fn().mockResolvedValue([
				{
					title: '정부 예산안 국회 제출',
					link: 'old',
					source: '연합',
					category: ['IT', '정치'],
					publishedAt: '2026-11-24 08:00:00',
					createdAt: new Date(),
					lead: '본문 앞부분',
				},
			]),
		};
		const ai = { embed: jest.fn(async (texts: string[]) => texts.map(() => [1, 0])) };
		const service = new PipelineLiveService(prisma as never, ai as never, crawled as never);
		service.begin('crawl');
		service.arrive(
			[
				{
					title: '정부 예산안 국회 제출…역대 최대',
					link: 'new',
					source: 'KBS',
					publishedAt: '2026-11-24 10:00:00',
					content: '비밀 본문',
				},
			],
			'정치',
		);
		const { events, today, hourly } = await service.live();
		// 오늘 저장한 40건 + 아직 저장 전인 1건
		expect(today).toBe(41);
		// 시간별 · 분야별: 24칸, 지금 칸은 저장한 정치 5건 + 저장 전 정치 1건
		expect(hourly).toHaveLength(24);
		expect(hourly.slice(-3)).toEqual([{ 경제: 7, 기타: 2 }, {}, { 정치: 6 }]);
		expect(hourly.slice(0, -3).every((hour) => !Object.keys(hour).length)).toBe(true);
		// 수집 중에는 방금 들어온 기사 (본문 없이)
		expect((await service.live()).arrivals).toEqual([
			{
				title: '정부 예산안 국회 제출…역대 최대',
				link: 'new',
				source: 'KBS',
				category: '정치',
				at: '2026-11-24T01:00:00.000Z',
			},
		]);
		expect(events).toHaveLength(1);
		expect(events[0]).toMatchObject({ id: 'old', category: '정치', outlets: 2 });
		expect(events[0].articles.map((a) => a.link)).toEqual(['old', 'new']);
		expect(JSON.stringify(events)).not.toContain('본문');
		expect(ai.embed.mock.calls.flat(2)).toEqual([
			'정부 예산안 국회 제출…역대 최대\n비밀 본문',
			'정부 예산안 국회 제출\n본문 앞부분',
		]);
		await service.finish('crawl', 'done');
		expect((await service.live()).arrivals).toEqual([]);
		// 이미 계산한 기사는 다시 계산하지 않는다
		expect(ai.embed).toHaveBeenCalledTimes(1);
	});

	it('서버를 켠 뒤 처음 물으면 남겨 둔 마지막 결과를 읽는다 (도는 것이 있으면 그것이 먼저)', async () => {
		// 예전에 남긴 뉴스레터 만들기 과정(summary)은 읽지 않는다
		const saved = [
			{ kind: 'crawl', data: { kind: 'crawl', status: 'done', steps: [], categories: [] } },
			{ kind: 'summary', data: { kind: 'summary', status: 'done', steps: [] } },
		];
		const { service, prisma } = setup(saved);
		service.setNextTimes(() => ({ crawl: '2026-11-24T05:00:00.000Z' }));
		const live = await service.live();
		expect(live.crawl?.status).toBe('done');
		expect(Object.keys(live)).not.toContain('summary');
		expect(live.next.crawl).toBe('2026-11-24T05:00:00.000Z');
		await service.live();
		expect(prisma.pipelineSnapshot.findMany).toHaveBeenCalledTimes(1);
	});
});
