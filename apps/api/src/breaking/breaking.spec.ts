import { AiUnavailable } from 'src/ai/ai.service';
import { BREAKING_LIMITS, breakingPrompt, cleanHeadline, eventsFrom, politeReason } from './breaking';
import { BreakingService } from './breaking.service';
import { kstStamp } from 'src/common/kst';

const article = (n: number, title = `기사 ${n}`) => ({
	title,
	link: `https://news.test/${n}`,
	source: '연합',
	category: '정치',
});

// 아래 판정 · 저장 테스트는 언론사 수 기준을 끄고 본다 (기준은 '여러 언론사가 다룬 사건만'에서 따로)
const anyOutlets = () => {
	let restore: jest.ReplaceProperty<number>;
	beforeEach(() => (restore = jest.replaceProperty(BREAKING_LIMITS, 'minOutlets', 1)));
	afterEach(() => restore.restore());
};

describe('속보 판정 규칙', () => {
	const articles = [article(1, '대통령 비상계엄 선포'), article(2, '계엄군 국회 진입'), article(3, '프로야구 결과')];

	anyOutlets();

	it(`${BREAKING_LIMITS.minScore}점 이상만, 기사 번호는 실제 기사로 (없는 번호 · 중복은 빼고), 점수 높은 순`, () => {
		const events = eventsFrom(
			{
				events: [
					{ score: 9, headline: '전국 휴교령', reason: '전국 단위 긴급 조치', items: [3] },
					{ score: 10, headline: ' 대통령, 비상계엄 선포 ', reason: '헌정 질서', items: [1, 2, 2, 9] },
					{ score: 8, headline: '정책 발표', reason: '', items: [1] },
					{ score: 10, headline: '기사 없음', reason: '', items: [99] },
				],
			},
			articles,
		);
		expect(events.map((e) => [e.score, e.headline, e.articles.map((a) => a.link)])).toEqual([
			[10, '대통령, 비상계엄 선포', ['https://news.test/1', 'https://news.test/2']],
			[9, '전국 휴교령', ['https://news.test/3']],
		]);
		expect(eventsFrom({ nope: 1 }, articles)).toEqual([]);
	});

	it('follows: 보여 준 이미 알린 속보 번호(S1부터)일 때만 그 자리로, 0 · 없는 번호 · 빠지면 새 사건(null)', () => {
		const follows = (value: unknown) =>
			eventsFrom(
				{ events: [{ score: 10, headline: '계엄 해제', reason: '', items: [1], follows: value }] },
				articles,
				2,
			)[0].follows;
		expect(follows(1)).toBe(0);
		expect(follows(2)).toBe(1);
		expect(follows(0)).toBeNull();
		expect(follows(3)).toBeNull();
		expect(follows(undefined)).toBeNull();
		expect(follows('x')).toBeNull();
	});

	it('프롬프트: 기준을 아주 엄격하게, 애매하면 낮게, 대부분은 하나도 없다', () => {
		const prompt = breakingPrompt(articles);
		expect(prompt).toContain('[1] (정치) 대통령 비상계엄 선포');
		expect(prompt).toContain('계엄 선포');
		expect(prompt).toContain('수능');
		expect(prompt).toContain('애매하면 낮게');
	});
});

describe('속보 말투: 한 줄은 신문 제목, 이유는 ~합니다', () => {
	it("이유: '~임 · ~함 · ~했다 · ~있음'으로 끝난 문장을 '~입니다 · ~합니다'로 (이미 맞는 문장은 그대로)", () => {
		expect(politeReason('증시가 급변해 사이드카가 발동된 긴급한 상황임.')).toBe(
			'증시가 급변해 사이드카가 발동된 긴급한 상황입니다.',
		);
		expect(politeReason('증시가 급락했다. 전 국민의 자산에 영향을 줌')).toBe(
			'증시가 급락했습니다. 전 국민의 자산에 영향을 줍니다.',
		);
		expect(politeReason('대응 체계를 가동함. 피해가 있음.')).toBe('대응 체계를 가동합니다. 피해가 있습니다.');
		expect(politeReason('인명 피해가 난 중대 사고입니다.')).toBe('인명 피해가 난 중대 사고입니다.');
		// 모르는 끝맺음은 건드리지 않는다
		expect(politeReason('물가가 크게 늘어난다')).toBe('물가가 크게 늘어난다.');
	});

	it("이유: 판정 말('…속보로 분류합니다')은 빼고, 앞에 까닭이 붙어 있으면 까닭만 남겨 맺는다", () => {
		expect(
			politeReason(
				'북한 최고 지도자의 이동은 한반도 및 동북아 정세에 직접적인 영향을 미치는 중대한 변수이므로 속보로 분류합니다.',
			),
		).toBe('북한 최고 지도자의 이동은 한반도 및 동북아 정세에 직접적인 영향을 미치는 중대한 변수입니다.');
		expect(politeReason('전국 교통이 멈춰 출근길에 바로 영향을 주므로 속보로 판단합니다.')).toBe(
			'전국 교통이 멈춰 출근길에 바로 영향을 줍니다.',
		);
		expect(politeReason('증시 거래가 20분간 멈췄습니다. 속보 기준에 해당합니다.')).toBe(
			'증시 거래가 20분간 멈췄습니다.',
		);
		expect(politeReason('피해가 커지고 있어서 속보로 알립니다.')).toBe('피해가 커지고 있습니다.');
		// 판정 말이 없으면 그대로 (속보라는 말이 들어가도 판정이 아니면 둔다)
		expect(politeReason('정부가 속보를 내고 대응에 나섰습니다.')).toBe('정부가 속보를 내고 대응에 나섰습니다.');
	});

	it('프롬프트: 이유는 구독자에게 그대로 보이는 두 문장(무슨 일 · 왜 중요한지), 판정 말은 쓰지 않게', () => {
		const prompt = breakingPrompt([]);
		expect(prompt).toContain('구독자에게 그대로 보이는 두 문장');
		expect(prompt).toContain('속보로 분류합니다');
	});

	it('한 줄: 말머리 · 끝 마침표를 뺀다', () => {
		expect(cleanHeadline('[속보]  코스피 매수 사이드카 발동.')).toBe('코스피 매수 사이드카 발동');
		expect(cleanHeadline('대통령, 비상계엄 선포')).toBe('대통령, 비상계엄 선포');
	});

	it('프롬프트: 한 줄은 명사로 끝나는 신문 제목, 이유는 모든 문장을 ~합니다로', () => {
		const prompt = breakingPrompt([article(1)]);
		expect(prompt).toContain('명사로 끝내고');
		expect(prompt).toContain("'~합니다 · ~입니다'로 끝냅니다");
	});
});

describe('속보 기준: 자주 뜨지 않게', () => {
	const articles = [article(1, '대통령 비상계엄 선포')];

	it(`여러 언론사가 다룬 사건만: ${BREAKING_LIMITS.minOutlets}곳보다 적으면 점수가 높아도 뺀다`, () => {
		const many = [article(1), article(2), article(3), article(4)].map((a, i) => ({
			...a,
			source: ['연합', 'KBS', 'KBS', 'MBC'][i],
		}));
		const judge = (items: number[]) =>
			eventsFrom({ events: [{ score: 10, headline: '계엄', reason: '', items }] }, many);
		// 연합 · KBS · KBS: 2곳
		expect(judge([1, 2, 3])).toEqual([]);
		// 연합 · KBS · MBC: 3곳
		expect(judge([1, 2, 4])).toHaveLength(1);
	});

	it('프롬프트: [속보]라도 사이드카 · 압수수색 · 판결 · 파업 협상 · 지역 사고는 8 이하', () => {
		const prompt = breakingPrompt(articles);
		for (const word of ['사이드카', '압수수색', '판결 선고', '막판 협상', '흉기 난동', '군용기'])
			expect(prompt).toContain(word);
	});
});

describe('BreakingService', () => {
	anyOutlets();
	/** 기사 (보도 시각: minutesAgo분 전, KST) */
	const news = (n: number, title: string, images: string[] = [], minutesAgo = 5) =>
		({
			...article(n, title),
			category: ['정치'],
			images,
			publishedAt: kstStamp(new Date(Date.now() - minutesAgo * 60_000)),
		}) as never;
	/** 최근에 알린 속보 (새것부터). 번호 · 사건 · 알린 때는 없으면 채운다 */
	type Recent = { headline: string; articles: unknown; id?: number; threadId?: number | null; detectedAt?: Date };
	const setup = (recent: Recent[] = []) => {
		const prisma = {
			breakingAlert: {
				findMany: jest
					.fn()
					.mockResolvedValue(recent.map((r, i) => ({ id: 100 - i, threadId: null, detectedAt: new Date(), ...r }))),
				createMany: jest.fn().mockResolvedValue({ count: 1 }),
				updateMany: jest.fn().mockResolvedValue({ count: 1 }),
				findUnique: jest.fn(),
				findFirst: jest.fn(),
				// 오늘 이미 자동으로 나갔거나 나갈 속보 수
				count: jest.fn().mockResolvedValue(0),
			},
			// 자동 발송 스위치 (행이 없으면 켜짐)
			scheduleConfig: { findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn().mockResolvedValue({}) },
			// 메일의 '속보만 받지 않기'
			user: { findUnique: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
		};
		const ai = { generate: jest.fn(), embed: jest.fn() };
		const mail = { sendHtmlMail: jest.fn().mockResolvedValue({}) };
		// 앞서(1시간 전보다 먼저) 나온 기사 제목: 이미 알려진 일인지 볼 때
		const crawled = { findTitlesPublishedBetween: jest.fn().mockResolvedValue([]) };
		return {
			prisma,
			ai,
			mail,
			crawled,
			service: new BreakingService(prisma as never, ai as never, mail as never, crawled as never),
		};
	};
	const judged = (events: unknown[]) => ({ text: JSON.stringify({ events }) });

	it('새 기사가 없으면 아무것도 부르지 않는다', async () => {
		const { ai, service } = setup();
		expect(await service.detect([])).toBe(0);
		expect(await service.detect(undefined)).toBe(0);
		expect(ai.generate).not.toHaveBeenCalled();
	});

	it(`속보는 지금 일어난 일만: 보도한 지 ${BREAKING_LIMITS.freshMinutes}분이 넘은 기사는 판정에 보내지 않는다`, async () => {
		const { ai, service } = setup();
		ai.generate.mockResolvedValue(judged([]));
		const late = BREAKING_LIMITS.freshMinutes + 5;
		expect(await service.detect([news(1, '어제 일어난 일', [], late)])).toBe(0);
		expect(ai.generate).not.toHaveBeenCalled();
		await service.detect([news(1, '방금 일어난 일', [], 3), news(2, '지난 일 정리', [], late)]);
		const prompt: string = ai.generate.mock.calls[0][0].prompt;
		expect(prompt).toContain('[1] (정치) 방금 일어난 일');
		expect(prompt).not.toContain('지난 일 정리');
	});

	it('사건이 알려진 지 1시간 안이어야: 앞서 나온 기사에 같은 소식이 있으면 빼고, 같은 사건의 새 국면은 남긴다', async () => {
		const { prisma, ai, crawled, service } = setup();
		crawled.findTitlesPublishedBetween.mockResolvedValue([
			{ title: '삼성전자 4%, SK하이닉스 8% 넘게 오르며 코스피 매수 사이드카 발동' },
			{ title: '대통령 비상계엄 선포' },
		]);
		ai.generate.mockResolvedValue(
			judged([
				{ score: 9, headline: '코스피 매수 사이드카', reason: '', items: [1] },
				{ score: 10, headline: '국회, 계엄 해제 요구안 가결', reason: '', items: [2] },
			]),
		);
		ai.embed.mockResolvedValue([
			[1, 0],
			[0, 1],
		]);
		await service.detect([news(1, '[속보] 코스피 매수 사이드카 발동'), news(2, '국회, 계엄 해제 요구안 가결')]);
		expect(prisma.breakingAlert.createMany.mock.calls[0][0].data.map((d: { headline: string }) => d.headline)).toEqual([
			'국회, 계엄 해제 요구안 가결',
		]);
		// 보도 시각이 [지금 − knownHours, 지금 − freshMinutes)인 기사
		const [start, end] = crawled.findTitlesPublishedBetween.mock.calls[0] as [Date, Date];
		expect(end.getTime() - start.getTime()).toBe(
			BREAKING_LIMITS.knownHours * 60 * 60 * 1000 - BREAKING_LIMITS.freshMinutes * 60 * 1000,
		);
	});

	it('이미 알린 속보를 판정 모델에 보여 준다: 같은 소식은 빼고, 같은 사건이라도 새로 일어난 일만', async () => {
		const { ai, service } = setup([{ headline: '대통령, 비상계엄 선포', articles: [] }]);
		ai.generate.mockResolvedValue(judged([]));
		await service.detect([news(1, '국회, 계엄 해제 요구안 가결')]);
		const prompt: string = ai.generate.mock.calls[0][0].prompt;
		expect(prompt).toContain('이미 알린 속보');
		expect(prompt).toMatch(/\[S1\] \(\d+월 \d+일\) 대통령, 비상계엄 선포/);
		expect(prompt).toContain('새로 일어난 일');
	});

	it(`같은 사건이 이어지는 소식이면 그 사건으로 잇는다: 최근 ${BREAKING_LIMITS.threadDays}일 속보를 오래된 것부터 S1 · S2로 보여 주고, follows가 가리킨 속보의 사건(맨 처음 속보)을 남긴다`, async () => {
		const days = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);
		const { prisma, ai, service } = setup([
			// 새것부터 (DB에서 읽은 순서)
			{ id: 52, threadId: 44, headline: '김정은 탑승 열차 베이징 도착', articles: [], detectedAt: days(1) },
			{ id: 44, threadId: null, headline: '김정은 평양 출발', articles: [], detectedAt: days(3) },
		]);
		ai.generate.mockResolvedValue(
			judged([
				{ score: 10, headline: '북중 정상회담 개최', reason: '', items: [1], follows: 2 },
				{ score: 9, headline: '전국 휴교령', reason: '', items: [2], follows: 0 },
			]),
		);
		ai.embed.mockResolvedValue([
			[1, 0, 0],
			[0, 1, 0],
			[0, 0, 1],
		]);
		await service.detect([news(1, '북중 정상회담'), news(2, '휴교령')]);
		const { where, take } = prisma.breakingAlert.findMany.mock.calls[0][0];
		expect(Date.now() - where.detectedAt.gte.getTime()).toBeCloseTo(
			BREAKING_LIMITS.threadDays * 24 * 60 * 60 * 1000,
			-4,
		);
		expect(take).toBe(BREAKING_LIMITS.threadAlerts);
		const prompt: string = ai.generate.mock.calls[0][0].prompt;
		expect(prompt.indexOf('[S1]')).toBeLessThan(prompt.indexOf('[S2]'));
		expect(prompt).toMatch(/\[S1\] .*김정은 평양 출발/);
		expect(prompt).toMatch(/\[S2\] .*김정은 탑승 열차 베이징 도착/);
		expect(prompt).toContain('follows');
		// S2(52)는 44의 사건이라 44로 잇는다. 새 사건은 null
		expect(
			prisma.breakingAlert.createMany.mock.calls[0][0].data.map((d: { headline: string; threadId: number | null }) => [
				d.headline,
				d.threadId,
			]),
		).toEqual([
			['북중 정상회담 개최', 44],
			['전국 휴교령', null],
		]);
		// 같은 소식인지 견주는 것은 dedupeHours 안의 것만 (사흘 전 44는 빼고 52만)
		expect(ai.embed.mock.calls[0][0]).toEqual(['북중 정상회담 개최', '전국 휴교령', '김정은 탑승 열차 베이징 도착']);
	});

	it(`기준을 넘는 사건은 ${BREAKING_LIMITS.holdMinutes}분 뒤 발송 예정으로 남긴다 (오픈 모델 먼저, Claude로 넘길 수 있게)`, async () => {
		const { prisma, ai, mail, service } = setup();
		ai.generate.mockResolvedValue(judged([{ score: 10, headline: '비상계엄 선포', reason: '헌정', items: [1] }]));
		ai.embed.mockResolvedValue([[1, 0]]);
		const before = Date.now();
		expect(await service.detect([news(1, '대통령 비상계엄 선포', ['https://img.test/1.jpg']), news(2, '야구')])).toBe(
			1,
		);
		expect(ai.generate.mock.calls[0][0]).toMatchObject({ stage: 'breaking-judge', prefer: 'open' });
		expect(ai.generate.mock.calls[0][0].fallback).toBeUndefined();
		const [row] = prisma.breakingAlert.createMany.mock.calls[0][0].data;
		expect(row).toMatchObject({
			status: 'scheduled',
			score: 10,
			headline: '비상계엄 선포',
			// 기사 대표 사진도 함께 남긴다 (홈 큰 속보 칸)
			articles: [
				{ title: '대통령 비상계엄 선포', link: 'https://news.test/1', source: '연합', image: 'https://img.test/1.jpg' },
			],
		});
		expect(row.sendAt.getTime() - before).toBeGreaterThanOrEqual(BREAKING_LIMITS.holdMinutes * 60 * 1000 - 50);
		// 운영자 알림은 주소가 설정된 경우에만 (테스트 환경에는 없음)
		expect(mail.sendHtmlMail).not.toHaveBeenCalled();
	});

	it('자동 발송이 꺼져 있으면 보류로 남긴다. 하루 건수로는 막지 않는다', async () => {
		const off = setup();
		off.prisma.scheduleConfig.findUnique.mockResolvedValue({ breakingAuto: false });
		off.ai.generate.mockResolvedValue(judged([{ score: 10, headline: '계엄', reason: '', items: [1] }]));
		off.ai.embed.mockResolvedValue([[1, 0]]);
		await off.service.detect([news(1, 'a')]);
		expect(off.prisma.breakingAlert.createMany.mock.calls[0][0].data[0]).toMatchObject({
			status: 'held',
			sendAt: null,
		});

		const many = setup();
		many.prisma.breakingAlert.count.mockResolvedValue(30);
		many.ai.generate.mockResolvedValue(
			judged([
				{ score: 10, headline: '계엄', reason: '', items: [1] },
				{ score: 9, headline: '휴교령', reason: '', items: [2] },
			]),
		);
		many.ai.embed.mockResolvedValue([
			[1, 0],
			[0, 1],
		]);
		await many.service.detect([news(1, 'a'), news(2, 'b')]);
		expect(many.prisma.breakingAlert.createMany.mock.calls[0][0].data.map((d: { status: string }) => d.status)).toEqual(
			['scheduled', 'scheduled'],
		);
	});

	it('최근 후보와 같은 사건은 다시 올리지 않는다: 관련 기사가 겹치거나 한 줄이 아주 비슷하면', async () => {
		const { prisma, ai, service } = setup([
			{ headline: '비상계엄 선포', articles: [{ title: '', link: 'https://news.test/1', source: '' }] },
			{ headline: '서울 지진', articles: [] },
		]);
		ai.generate.mockResolvedValue(
			judged([
				{ score: 10, headline: '계엄 해제 요구', reason: '', items: [1] }, // 기사 겹침
				{ score: 10, headline: '서울 규모 7 지진', reason: '', items: [2] }, // 한 줄이 비슷함
				{ score: 9, headline: '전국 휴교령', reason: '', items: [3] },
			]),
		);
		ai.embed.mockResolvedValue([
			[1, 0, 0],
			[0, 1, 0],
			[0, 0, 1],
			[1, 0, 0],
			[0, 0.99, 0.1],
		]);
		expect(await service.detect([news(1, 'a'), news(2, 'b'), news(3, 'c')])).toBe(1);
		expect(prisma.breakingAlert.createMany.mock.calls[0][0].data.map((d: { headline: string }) => d.headline)).toEqual([
			'전국 휴교령',
		]);
	});

	it('판정을 못 하면 이번 회차는 건너뛴다 (던지지 않음)', async () => {
		const { prisma, ai, service } = setup();
		ai.generate.mockRejectedValue(new AiUnavailable('429'));
		expect(await service.detect([news(1, 'a')])).toBe(0);
		expect(prisma.breakingAlert.createMany).not.toHaveBeenCalled();
	});

	it('보내지 않기 · 지금 바로 보내기는 아직 안 나간 것(보류 · 보낼 시각 전 발송 예정)만, 나갔거나 취소했으면 CONFLICT · 없으면 NOT_FOUND', async () => {
		const { prisma, service } = setup();
		expect(await service.decide(3, 'cancel', 7)).toEqual({ id: 3, status: 'canceled' });
		const { where, data } = prisma.breakingAlert.updateMany.mock.calls[0][0];
		expect(where.id).toBe(3);
		expect(where.OR).toEqual([{ status: 'held' }, { status: 'scheduled', sendAt: { gt: expect.any(Date) } }]);
		expect(data).toMatchObject({ status: 'canceled', sendAt: null, decidedBy: 7 });

		expect(await service.decide(3, 'send', 7)).toEqual({ id: 3, status: 'scheduled' });
		expect(prisma.breakingAlert.updateMany.mock.calls[1][0].data).toMatchObject({ status: 'scheduled', decidedBy: 7 });

		prisma.breakingAlert.updateMany.mockResolvedValue({ count: 0 });
		prisma.breakingAlert.findUnique.mockResolvedValueOnce({ id: 3 });
		await expect(service.decide(3, 'cancel', 7)).rejects.toMatchObject({ code: 'CONFLICT' });
		prisma.breakingAlert.findUnique.mockResolvedValueOnce(null);
		await expect(service.decide(4, 'cancel', 7)).rejects.toMatchObject({ code: 'NOT_FOUND' });
	});

	it('홈 속보 띠: 나간 것(발송함 · 보낼 시각이 지난 발송 예정) 가운데 가장 최근 것, 오래돼도 (닫기는 사용자가), 없으면 null', async () => {
		const { prisma, service } = setup();
		prisma.breakingAlert.findFirst.mockResolvedValueOnce(null);
		expect(await service.latestNotice()).toBeNull();
		const now = new Date('2026-11-24T12:00:00Z');
		prisma.breakingAlert.findFirst.mockResolvedValueOnce({
			id: 5,
			headline: '비상계엄 선포',
			reason: '헌정',
			articles: [
				{ title: 't', link: 'l', source: 's' },
				{ title: 't2', link: 'l2', source: 's', image: 'https://img.test/2.jpg' },
			],
			detectedAt: new Date('2026-11-24T11:50:00Z'),
		});
		// 사진은 관련 기사 가운데 사진이 있는 첫 기사의 것
		expect(await service.latestNotice(now)).toMatchObject({
			id: 5,
			headline: '비상계엄 선포',
			image: 'https://img.test/2.jpg',
		});
		const { where } = prisma.breakingAlert.findFirst.mock.calls[1][0];
		expect(where.OR).toEqual([{ status: 'sent' }, { status: 'scheduled', sendAt: { lte: now } }]);
		expect(where.detectedAt).toBeUndefined();
	});

	it('지난 속보: 나간 것만(메일 보냄 · 보낼 시각이 지난 발송 예정), 하나를 볼 때도 같은 조건이고 없으면 NOT_FOUND', async () => {
		const { prisma, service } = setup();
		const now = new Date('2026-11-24T12:00:00Z');
		prisma.breakingAlert.findMany.mockResolvedValueOnce([
			{ id: 3, headline: 'h', reason: '큰 일입니다.', articles: [], detectedAt: now },
		]);
		expect(await service.archive(now)).toEqual([
			{
				id: 3,
				headline: 'h',
				reason: '큰 일입니다.',
				articles: [],
				detectedAt: now.toISOString(),
				image: null,
				thread: 3,
			},
		]);
		// 이어지는 속보는 그 사건(맨 처음 속보)의 번호
		prisma.breakingAlert.findMany.mockResolvedValueOnce([
			{ id: 7, threadId: 3, headline: 'h', reason: '', articles: [], detectedAt: now },
		]);
		expect((await service.archive(now))[0].thread).toBe(3);
		expect(prisma.breakingAlert.findMany.mock.calls[0][0].where.OR).toEqual([
			{ status: 'sent' },
			{ status: 'scheduled', sendAt: { lte: now } },
		]);
		prisma.breakingAlert.findFirst.mockResolvedValueOnce(null);
		await expect(service.archiveItem(9, now)).rejects.toMatchObject({ code: 'NOT_FOUND' });
		expect(prisma.breakingAlert.findFirst.mock.calls[0][0].where).toMatchObject({ id: 9 });
	});

	it("'속보만 받지 않기': 확인은 가린 주소 · 받는지(바꾸지 않음), 끄기는 여러 번 불러도 같은 결과", async () => {
		const { prisma, service } = setup();
		prisma.user.findUnique.mockResolvedValueOnce({ email: 'hello@test.dev', breakingMail: true });
		expect(await service.offTarget(1)).toEqual({ email: 'he***@test.dev', receiving: true });
		expect(prisma.user.updateMany).not.toHaveBeenCalled();
		expect(await service.turnOff(1)).toEqual({ turnedOff: true });
		expect(prisma.user.updateMany).toHaveBeenCalledWith({
			where: { id: 1, breakingMail: true },
			data: { breakingMail: false },
		});
		prisma.user.updateMany.mockResolvedValueOnce({ count: 0 });
		expect(await service.turnOff(1)).toEqual({ turnedOff: false });
	});

	it('자동 발송 끄기 · 켜기는 설정 행에 남긴다', async () => {
		const { prisma, service } = setup();
		expect(await service.setAuto(false)).toEqual({ auto: false });
		expect(prisma.scheduleConfig.upsert.mock.calls[0][0]).toMatchObject({ update: { breakingAuto: false } });
	});
});
