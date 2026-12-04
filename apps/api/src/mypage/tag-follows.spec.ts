import { TAG_FOLLOW_LIMIT, TagFollowsService } from './tag-follows.service';

const setup = (existing: { tag: string }[] = []) => {
	const prisma = {
		tagFollow: {
			findMany: jest.fn().mockResolvedValue(existing),
			findUnique: jest.fn(async ({ where }) => existing.find((e) => e.tag === where.userId_tag.tag) ?? null),
			count: jest.fn().mockResolvedValue(existing.length),
			create: jest.fn().mockResolvedValue({}),
			deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
		},
	};
	// 뉴스레터 태그 표기에 맞춘다: 'nvidia' → '엔비디아'
	const tags = {
		canonicalize: jest.fn(async (list: string[]) => list.map((t) => (t.toLowerCase() === 'nvidia' ? '엔비디아' : t))),
	};
	return {
		service: new TagFollowsService(prisma as never, tags as never),
		prisma,
	};
};

describe('태그 팔로우 (#123 5단계)', () => {
	it('뉴스레터 태그 표기로 맞춰 저장한다', async () => {
		const { service, prisma } = setup();
		expect(await service.follow(7, ' NVIDIA ')).toEqual({ tag: '엔비디아' });
		expect(prisma.tagFollow.create).toHaveBeenCalledWith({
			data: { userId: 7, tag: '엔비디아' },
		});
	});

	it('이미 팔로우한 태그는 그대로, 20개를 넘으면 거절한다', async () => {
		const already = setup([{ tag: '엔비디아' }]);
		await already.service.follow(7, '엔비디아');
		expect(already.prisma.tagFollow.create).not.toHaveBeenCalled();

		const full = setup(Array.from({ length: TAG_FOLLOW_LIMIT }, (_, i) => ({ tag: `태그${i}` })));
		await expect(full.service.follow(7, '금리')).rejects.toMatchObject({
			code: 'TAG_FOLLOW_LIMIT',
		});
	});

	it('끊기는 그 사람 것만', async () => {
		const { service, prisma } = setup();
		await service.unfollow(7, '금리');
		expect(prisma.tagFollow.deleteMany).toHaveBeenCalledWith({
			where: { userId: 7, tag: '금리' },
		});
	});

	it('마이페이지: 태그마다 뉴스레터는 새것부터, 태그는 가장 최근 뉴스레터가 늦은 것부터 (뉴스레터가 없으면 뒤, 그 안에서는 최근에 팔로우한 것부터)', async () => {
		const day = (d: string) => new Date(`2026-11-${d}T00:00:00Z`);
		const { service, prisma } = setup();
		prisma.tagFollow.findMany.mockResolvedValue([
			{ tag: '금리', createdAt: day('01') },
			{ tag: '반도체', createdAt: day('02') },
			{ tag: '없는태그', createdAt: day('03') },
			{ tag: '새태그', createdAt: day('04') },
		]);
		// DB가 새것부터 준다 (ORDER BY createdAt DESC)
		const news: Record<string, { id: number; title: string; createdAt: Date; category: string }[]> = {
			금리: [{ id: 3, title: '금리 셋', createdAt: day('10'), category: '경제' }],
			반도체: [
				{ id: 9, title: '반도체 둘', createdAt: day('20'), category: 'IT' },
				{ id: 5, title: '반도체 하나', createdAt: day('08'), category: 'IT' },
			],
			없는태그: [],
			새태그: [],
		};
		(prisma as unknown as { $queryRaw: jest.Mock }).$queryRaw = jest.fn(
			async (sql: { values: unknown[] }) => news[sql.values[0] as string],
		);
		const list = await service.listWithNews(7);
		expect(list.map((r) => r.tag)).toEqual(['반도체', '금리', '새태그', '없는태그']);
		expect(list[0].news.map((n) => n.id)).toEqual([9, 5]);
	});
});
