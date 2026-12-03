import { Injectable, Logger, Optional } from '@nestjs/common';
import type {
	BreakingAdminView,
	BreakingArchiveItem,
	BreakingArticle,
	BreakingNotice,
	BreakingStatus,
} from '@newpick/shared';
import type { BreakingAlert as BreakingRow } from '@prisma/client';
import { maskEmail } from 'src/subscriber/subscriber.service';
import { MysqlPrismaService } from 'src/prisma/mysql.service';
import { AiService } from 'src/ai/ai.service';
import { MailService } from 'src/mail/mail.service';
import { AppException } from 'src/common/errors/app.exception';
import { cosine, titleSimilarity } from 'src/ai-summary/article-prep';
import { CrawlingRepository } from 'src/crawling/crawling.repository';
import { env } from 'src/config/env';
import { kstStamp } from 'src/common/kst';
import type { CrawledNews } from 'src/crawling/schema/crawling.schema';
import {
	BREAKING_LIMITS,
	BREAKING_SCHEMA,
	BREAKING_SYSTEM,
	BreakingEvent,
	BreakingInput,
	breakingPrompt,
	cleanHeadline,
	eventsFrom,
	politeReason,
} from './breaking';

const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;
/** 자동 발송 스위치가 든 행 (schedule_configs) */
const CONFIG_ID = 1;

const articlesOf = (value: unknown): BreakingArticle[] => (Array.isArray(value) ? (value as BreakingArticle[]) : []);

/**
 * 속보 찾기 · 자동 발송 예약 (속보 뉴스레터 1단계).
 * 매시 수집 뒤 새 기사 제목을 판정해 기준(BREAKING_LIMITS.minScore)을 넘는 사건을 '발송 예정'으로 두고(holdMinutes 뒤),
 * 운영자에게 알린다. 그 사이 관리자가 '보내지 않기'로 막거나 '지금 바로 보내기'로 당길 수 있다.
 * 자동 발송이 꺼져 있거나 하루 상한을 넘으면 '보류'로 남는다. 메일로 보내는 것은 BreakingSendService (2단계).
 * 나간 속보는 홈 속보 띠 · 큰 칸과 사이트의 지난 속보(/breaking)에 보인다
 */
@Injectable()
export class BreakingService {
	private readonly logger = new Logger(BreakingService.name);

	constructor(
		private readonly prisma: MysqlPrismaService,
		private readonly ai: AiService,
		private readonly mail: MailService,
		/** 앞서 나온 기사 (이미 알려진 일인지 볼 때). 없으면 그 확인은 건너뛴다 */
		@Optional() private readonly crawled?: CrawlingRepository,
	) {}

	/** 매시 수집 뒤: 새로 모은 기사로 속보 후보를 판정해 남긴다. 남긴 후보 수 */
	async detect(news: CrawledNews[] | undefined) {
		// 속보는 지금 일어난 일만: 보도한 지 freshMinutes 안의 기사만 (네이버 보도 시각은 KST 'YYYY-MM-DD HH:mm:ss')
		const since = kstStamp(new Date(Date.now() - BREAKING_LIMITS.freshMinutes * MINUTE));
		const articles: BreakingInput[] = (news ?? [])
			.filter((n) => n.title?.trim() && typeof n.publishedAt === 'string' && n.publishedAt >= since)
			.slice(-BREAKING_LIMITS.maxArticles)
			.map((n) => ({
				title: n.title.trim(),
				link: n.link,
				source: n.source,
				category: n.category?.[0] ?? '',
				// 홈 큰 속보 칸에 쓸 사진 (수집할 때 모은 대표 사진)
				...(n.images?.[0] ? { image: n.images[0] } : {}),
			}));
		if (!articles.length) return 0;

		// 최근에 알린 속보: 판정 모델에 번호를 붙여 보여 주고(같은 소식은 빼고, 새로 일어난 일만, 같은 사건이 이어지면 그 번호로 잇게),
		// 판정 뒤에도 dedupeHours 안의 것과 한 번 더 견준다
		const sent = (
			await this.prisma.breakingAlert.findMany({
				where: { detectedAt: { gte: new Date(Date.now() - BREAKING_LIMITS.threadDays * 24 * HOUR) } },
				select: { id: true, threadId: true, headline: true, articles: true, detectedAt: true },
				orderBy: { detectedAt: 'desc' },
				take: BREAKING_LIMITS.threadAlerts,
			})
		).reverse();
		const dedupeSince = Date.now() - BREAKING_LIMITS.dedupeHours * HOUR;
		const recent = sent.filter((r) => r.detectedAt.getTime() >= dedupeSince);
		let events: BreakingEvent[];
		try {
			// 오픈 모델(무료)이 먼저, 안 되면 하루 예산 안에서 Claude로: 속보를 놓치지 않게
			const { text } = await this.ai.generate({
				stage: 'breaking-judge',
				prefer: 'open',
				system: BREAKING_SYSTEM,
				prompt: breakingPrompt(
					articles,
					sent.map((r) => ({ headline: cleanHeadline(r.headline), day: kstDay(r.detectedAt) })),
				),
				schema: BREAKING_SCHEMA,
				maxTokens: 800,
			});
			events = eventsFrom(JSON.parse(text), articles, sent.length);
		} catch (error) {
			this.logger.warn(`속보 판정 실패 (이번 회차는 건너뜀): ${(error as Error).message}`);
			return 0;
		}
		if (!events.length) return 0;

		const fresh = await this.withoutRepeats(await this.onlyNew(events), recent);
		if (!fresh.length) return 0;
		// 자동 발송이 꺼져 있으면 보류 (관리자가 직접 보낼 수 있다). 하루 건수는 막지 않는다: 정말 중요한 일이면 몇 건이든 알린다
		const scheduled = await this.isAuto();
		const sendAt = new Date(Date.now() + BREAKING_LIMITS.holdMinutes * MINUTE);
		const rows = fresh.map((e) => {
			return {
				status: scheduled ? 'scheduled' : 'held',
				sendAt: scheduled ? sendAt : null,
				score: e.score,
				headline: e.headline,
				// 같은 사건의 앞선 속보가 있으면 그 사건(맨 처음 속보)으로 잇는다. 없으면 null: 이 속보가 사건의 처음
				threadId: e.follows === null ? null : (sent[e.follows].threadId ?? sent[e.follows].id),
				reason: e.reason,
				articles: e.articles.map(({ title, link, source, image }) => ({
					title,
					link,
					source,
					...(image ? { image } : {}),
				})),
			};
		});
		await this.prisma.breakingAlert.createMany({ data: rows });
		this.logger.warn(
			`속보 ${rows.length}건: ${rows.map((r) => `[${r.score}·${r.status === 'scheduled' ? '발송 예정' : '보류'}] ${r.headline}`).join(' / ')}`,
		);
		await this.notify(rows).catch((error) => this.logger.warn(`속보 알림 메일 실패: ${(error as Error).message}`));
		return fresh.length;
	}

	/**
	 * 알려진 지 freshMinutes 안인 사건만: 기사 발행 시각이 아니라 사건이 처음 알려진 때로 본다.
	 * 그보다 앞서(knownHours 안) 나온 기사 가운데 이번 사건 기사와 제목이 knownSimilarity 넘게 겹치는 것이 있으면 이미 알려진 일.
	 * 앞선 기사를 못 읽으면 판정 모델의 판단만 쓴다
	 */
	private async onlyNew(events: BreakingEvent[]) {
		if (!events.length || !this.crawled) return events;
		const now = Date.now();
		let earlier: string[];
		try {
			earlier = (
				await this.crawled.findTitlesPublishedBetween(
					new Date(now - BREAKING_LIMITS.knownHours * HOUR),
					new Date(now - BREAKING_LIMITS.freshMinutes * MINUTE),
					BREAKING_LIMITS.knownArticles,
				)
			).map((a) => a.title);
		} catch (error) {
			this.logger.warn(`앞선 기사 읽기 실패 (이미 알려진 일인지 건너뜀): ${(error as Error).message}`);
			return events;
		}
		return events.filter((event) => {
			const known = earlier.find((old) =>
				event.articles.some((a) => titleSimilarity(a.title, old) >= BREAKING_LIMITS.knownSimilarity),
			);
			if (known) this.logger.log(`속보 후보 뺌 (이미 알려진 일): ${event.headline} ← ${known}`);
			return !known;
		});
	}

	/**
	 * 같은 소식은 두 번 올리지 않는다: 최근 후보와 관련 기사가 겹치거나, 한 줄이 아주 비슷하면 뺀다.
	 * 같은 사건이라도 새로 일어난 일은 한 줄이 달라 남는다 (판정 모델이 이미 알린 속보를 보고 새 소식만 돌려준다).
	 * 이번 판정 안에서도 서로 견준다. 임베딩을 못 하면 기사 겹침만 본다
	 */
	private async withoutRepeats(events: BreakingEvent[], recent: { headline: string; articles: unknown }[]) {
		let vectors: number[][] | null = null;
		try {
			vectors = await this.ai.embed([...events.map((e) => e.headline), ...recent.map((r) => r.headline)]);
		} catch {
			vectors = null;
		}
		const kept: number[] = [];
		const links = (i: number) =>
			new Set(
				i < events.length
					? events[i].articles.map((a) => a.link)
					: articlesOf(recent[i - events.length].articles).map((a) => a.link),
			);
		const same = (i: number, j: number) => {
			const a = links(i);
			if ([...links(j)].some((link) => a.has(link))) return true;
			return !!vectors && cosine(vectors[i], vectors[j]) >= BREAKING_LIMITS.sameEvent;
		};
		events.forEach((_, i) => {
			const seen = [...kept, ...recent.map((_, r) => events.length + r)];
			if (!seen.some((j) => same(i, j))) kept.push(i);
		});
		return kept.map((i) => events[i]);
	}

	/**
	 * 운영자에게 알림 (ADMIN_NOTIFY_EMAIL이 있을 때만): 몇 분 뒤 저절로 나가니 이상하면 관리자 › 속보에서 막도록.
	 * 메일 링크를 누르자마자 취소하지는 않는다 (메일 프로그램이 링크를 미리 열어 보면 저절로 취소될 수 있다)
	 */
	private async notify(
		rows: { status: string; score: number; headline: string; reason: string; articles: BreakingArticle[] }[],
	) {
		const to = env.adminNotifyEmail;
		if (!to) return;
		const link = `${env.frontendUrl}/admin/breaking`;
		const html = [
			`<p>속보를 찾았습니다. <strong>발송 예정</strong>인 것은 ${BREAKING_LIMITS.holdMinutes}분 뒤 저절로 나갑니다. 잘못 판정했으면 관리자 › 속보에서 '보내지 않기'를 눌러 주세요.</p>`,
			...rows.map(
				(r) =>
					`<p><strong>[${r.score}점 · ${r.status === 'scheduled' ? '발송 예정' : '보류'}] ${escape(r.headline)}</strong><br>${escape(r.reason)}</p><ul>${r.articles
						.map((a) => `<li><a href="${escape(a.link)}">${escape(a.title)}</a> (${escape(a.source)})</li>`)
						.join('')}</ul>`,
			),
			`<p><a href="${escape(link)}">관리자 › 속보 열기</a></p>`,
		].join('');
		await this.mail.sendHtmlMail(to, '', html, `[속보] ${rows[0].headline}`);
	}

	/** 자동 발송 스위치 (행이 없으면 켜짐) */
	private async isAuto() {
		const row = await this.prisma.scheduleConfig.findUnique({
			where: { id: CONFIG_ID },
			select: { breakingAuto: true },
		});
		return row?.breakingAuto ?? true;
	}

	/** 자동 발송 켜기 · 끄기 (끄면 새 후보는 보류. 이미 발송 예정인 것은 그대로라 따로 막는다) */
	async setAuto(auto: boolean) {
		await this.prisma.scheduleConfig.upsert({
			where: { id: CONFIG_ID },
			create: { id: CONFIG_ID, breakingAuto: auto },
			update: { breakingAuto: auto },
		});
		return { auto };
	}

	/** 관리자 › 속보: 자동 발송 스위치 + 최근 속보 (새것부터) */
	async adminView(): Promise<BreakingAdminView> {
		const [auto, rows] = await Promise.all([
			this.isAuto(),
			this.prisma.breakingAlert.findMany({ orderBy: { detectedAt: 'desc' }, take: 50 }),
		]);
		return {
			auto,
			holdMinutes: BREAKING_LIMITS.holdMinutes,
			alerts: rows.map((row) => ({
				id: row.id,
				status: row.status as BreakingStatus,
				score: row.score,
				headline: row.headline,
				reason: row.reason,
				articles: articlesOf(row.articles),
				detectedAt: row.detectedAt.toISOString(),
				sendAt: row.sendAt?.toISOString() ?? null,
				decidedAt: row.decidedAt?.toISOString() ?? null,
				sentAt: row.sentAt?.toISOString() ?? null,
				recipients: row.recipients,
				nightPending: row.nightPending,
			})),
		};
	}

	/**
	 * 관리자: 보내지 않기(발송 예정 · 보류 → 보내지 않음) · 지금 바로 보내기(발송 예정 · 보류 → 보낼 시각을 지금으로).
	 * 이미 나간 것(발송함, 또는 보낼 시각이 지난 발송 예정)과 보내지 않음은 바꿀 수 없다 (CONFLICT)
	 */
	async decide(id: number, decision: 'cancel' | 'send', userId: number) {
		const now = new Date();
		const open = { id, OR: [{ status: 'held' }, { status: 'scheduled', sendAt: { gt: now } }] };
		const { count } = await this.prisma.breakingAlert.updateMany({
			where: open,
			data:
				decision === 'cancel'
					? { status: 'canceled', sendAt: null, decidedAt: now, decidedBy: userId }
					: { status: 'scheduled', sendAt: now, decidedAt: now, decidedBy: userId },
		});
		if (count) return { id, status: decision === 'cancel' ? 'canceled' : 'scheduled' };
		const exists = await this.prisma.breakingAlert.findUnique({ where: { id }, select: { id: true } });
		throw new AppException(exists ? 'CONFLICT' : 'NOT_FOUND');
	}

	/** 홈 속보 띠 · 큰 칸: 나간 속보 가운데 가장 최근 것 (취소할 시간이 지났거나 메일 보냄). 더 새 속보가 나오거나 사용자가 닫을 때까지 보인다. 없으면 null */
	async latestNotice(now = new Date()): Promise<BreakingNotice | null> {
		const row = await this.prisma.breakingAlert.findFirst({
			where: {
				...published(now),
			},
			orderBy: { detectedAt: 'desc' },
		});
		return row ? noticeOf(row) : null;
	}

	/** 지난 속보 (사이트 /breaking): 나간 속보, 새것부터 */
	async archive(now = new Date()): Promise<BreakingArchiveItem[]> {
		const rows = await this.prisma.breakingAlert.findMany({
			where: published(now),
			orderBy: { detectedAt: 'desc' },
			take: ARCHIVE_SIZE,
		});
		return rows.map(noticeOf);
	}

	/** 지난 속보 하나 (메일의 '뉴픽에서 보기'). 아직 나가지 않았거나(발송 예정 · 보류) 미발행이면 없음 */
	async archiveItem(id: number, now = new Date()): Promise<BreakingArchiveItem> {
		const row = await this.prisma.breakingAlert.findFirst({ where: { id, ...published(now) } });
		if (!row) throw new AppException('NOT_FOUND');
		return noticeOf(row);
	}

	/** 메일의 '속보만 받지 않기' 확인 화면: 가린 주소 · 지금 받는지. 아무것도 바꾸지 않는다 (메일 검사기가 미리 열어도) */
	async offTarget(userId: number) {
		const user = await this.prisma.user.findUnique({
			where: { id: userId },
			select: { email: true, breakingMail: true },
		});
		return user ? { email: maskEmail(user.email), receiving: user.breakingMail } : null;
	}

	/** 속보 메일만 끈다 (매일 메일은 그대로). 여러 번 불러도 같은 결과 */
	async turnOff(userId: number) {
		const { count } = await this.prisma.user.updateMany({
			where: { id: userId, breakingMail: true },
			data: { breakingMail: false },
		});
		if (count) this.logger.log(`속보 메일 끄기: 회원 ${userId}`);
		return { turnedOff: count > 0 };
	}
}

/** 지난 속보 한 번에 보이는 수 (하루에 몇 건 되지 않아 몇 주치) */
const ARCHIVE_SIZE = 60;

/** 나간 속보: 메일 보냄, 또는 취소할 시간이 지난 발송 예정 (메일 회차가 돌기 전 잠깐) */
const published = (now: Date) => ({ OR: [{ status: 'sent' }, { status: 'scheduled', sendAt: { lte: now } }] });

const noticeOf = (row: BreakingRow): BreakingNotice => {
	const articles = articlesOf(row.articles);
	return {
		id: row.id,
		// 예전에 남은 것도 같은 말투로 (판정 모델이 '~임' · '~입니다'를 섞어 썼다), 판정 말('…속보로 분류합니다')은 빼고
		headline: cleanHeadline(row.headline),
		reason: politeReason(row.reason),
		articles,
		detectedAt: row.detectedAt.toISOString(),
		image: articles.find((a) => a.image)?.image ?? null,
		thread: row.threadId ?? row.id,
	};
};

/** '12월 2일' (KST): 판정 모델에 보여 주는 이미 알린 속보의 날 */
const kstDay = (date: Date) =>
	new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' }).format(date);

const escape = (text: string) =>
	text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
