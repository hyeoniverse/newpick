import { Injectable, Logger, Optional } from '@nestjs/common';
import type { PipelineKind, PipelineLive, PipelineRun, PipelineState, PipelineStep } from '@newpick/shared';
import { MysqlPrismaService } from 'src/prisma/mysql.service';
import { AiService } from 'src/ai/ai.service';
import { errorMessage } from 'src/common/error-message';
import { CrawlingRepository } from 'src/crawling/crawling.repository';
import { kstDayRange } from 'src/common/kst';
import { FeedSource, PIPELINE_LIMITS, PIPELINE_STEPS, eventsOf, kstPublished } from './pipeline';
import type { PipelineEvent } from '@newpick/shared';

/** 수집한 기사 가운데 분야별 건수에 쓰는 것 */
export type PipelineArticle = { category?: string[] };

const KINDS: PipelineKind[] = ['crawl'];
const HOUR_MS = 60 * 60 * 1000;
const hourStart = (ms: number) => ms - (ms % HOUR_MS);
type Hourly = PipelineLive['hourly'];
const emptyHours = (length: number = PIPELINE_LIMITS.hours): Hourly => Array.from({ length }, () => ({}));
/** 분야 이름이 없는 기사는 이 이름으로 센다 */
const NO_CATEGORY = '기타';

/** at 때 센 시간별 수를 now 기준으로: 그사이 시간이 넘어갔으면 넘어간 만큼 앞을 버리고 뒤에 빈 칸 (다시 셀 때까지) */
export function hoursFrom(hourly: Hourly, at: number, now: number): Hourly {
	const length = PIPELINE_LIMITS.hours;
	const shift = Math.min(length, Math.max(0, Math.round((hourStart(now) - hourStart(at)) / HOUR_MS)));
	const base = hourly.length === length ? hourly : emptyHours();
	return [...base.slice(shift), ...emptyHours(shift)].map((hour) => ({ ...hour }));
}

/**
 * 홈 실시간 뉴스: 최근 하루 모은 기사를 사건별로 묶은 것(제목 · 언론사 · 분야 · 시각)과 수집 과정.
 * 사건 목록은 뒤에서 만들어 두고 물으면 바로 준다: 수집 중에는 분야를 읽을 때마다, 끝나면 바로, 그 밖에는 1분이 지나면 다시.
 * 묶기는 제목 비교 + 임베딩(무료 오픈 모델, 기사마다 한 번만 계산해 기억). 과정은 끝나면 DB에 남긴다(서버를 다시 켜도 보이게).
 * 기록이 실패해도 수집에는 영향이 없다. 다음 예약 시각은 SchedulerService가 알려 준다 (서로 모듈을 물지 않게)
 */
@Injectable()
export class PipelineLiveService {
	private readonly logger = new Logger(PipelineLiveService.name);
	private readonly runs = new Map<PipelineKind, PipelineRun>();
	private loaded = false;
	private nextTimes: () => PipelineLive['next'] = () => ({ crawl: null });
	/** 이번 수집에서 들어온 기사 (저장 전, 새것이 뒤) */
	private incoming: FeedSource[] = [];
	/** 만들어 둔 사건 목록과 만든 때 */
	private events: { at: number; list: PipelineEvent[]; today: number; hourly: Hourly } | null = null;
	/** 지금 만드는 중이면 그 작업 (한 번에 하나만) */
	private building: Promise<void> | null = null;
	/** 만드는 동안 다시 만들 일이 생겼다 (분야를 하나 더 읽음 등) */
	private dirty = false;
	/** 기사 링크 → 임베딩 (기사마다 한 번만 계산) */
	private readonly vectors = new Map<string, number[]>();

	constructor(
		private readonly prisma: MysqlPrismaService,
		private readonly ai: AiService,
		@Optional() private readonly crawled?: CrawlingRepository,
	) {}

	/** 다음 예약 시각을 알려 줄 곳 (SchedulerService) */
	setNextTimes(fn: () => PipelineLive['next']) {
		this.nextTimes = fn;
	}

	begin(kind: PipelineKind) {
		if (kind === 'crawl') this.incoming = [];
		this.runs.set(kind, {
			kind,
			status: 'running',
			startedAt: new Date().toISOString(),
			finishedAt: null,
			steps: PIPELINE_STEPS[kind].map((step) => ({ ...step, state: 'waiting' })),
			categories: [],
		});
	}

	/** 단계 하나 바꾸기 (도는 중일 때만) */
	step(kind: PipelineKind, key: string, patch: Partial<Omit<PipelineStep, 'key' | 'label'>>) {
		const step = this.active(kind)?.steps.find((s) => s.key === key);
		if (step) Object.assign(step, patch);
	}

	/** 수집 중 분야 하나를 읽어 들어온 기사 (제목 · 링크 · 언론사 · 보도 시각, 묶기에 본문 앞부분). 바로 사건 목록을 다시 만든다 */
	arrive(
		items: {
			title: string;
			link: string;
			source?: string | null;
			publishedAt?: string | null;
			content?: string | null;
		}[],
		category: string,
	) {
		if (!this.active('crawl')) return;
		const now = new Date();
		for (const item of items)
			this.incoming.push({
				title: item.title,
				link: item.link,
				source: item.source,
				category,
				at: kstPublished(item.publishedAt) ?? now,
				text: `${item.title}\n${(item.content ?? '').slice(0, 300)}`,
			});
		void this.rebuild();
	}

	/** 수집한 기사로 분야별 건수를 채운다 (같은 사건 묶기는 사건 목록을 만들 때 한다) */
	describe(kind: PipelineKind, articles: PipelineArticle[]) {
		const run = this.active(kind);
		if (!run) return;
		const counts = new Map<string, number>();
		for (const article of articles) {
			const name = article.category?.at(-1);
			if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
		}
		run.categories = [...counts].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
	}

	/** 끝: 아직 기다리는 단계는 건너뜀으로, 도는 단계는 결과에 따라 */
	async finish(kind: PipelineKind, status: 'done' | 'failed') {
		const run = this.active(kind);
		if (!run) return;
		run.status = status;
		run.finishedAt = new Date().toISOString();
		if (kind === 'crawl') {
			// 저장된 기사를 다시 읽어 들어온 기사를 대신한다
			this.incoming = [];
			void this.rebuild();
		}
		const close = (state: PipelineState): PipelineState =>
			state === 'running' ? (status === 'done' ? 'done' : 'failed') : state === 'waiting' ? 'skipped' : state;
		for (const step of run.steps) step.state = close(step.state);
		try {
			await this.prisma.pipelineSnapshot.upsert({
				where: { kind },
				create: { kind, data: run as object },
				update: { data: run as object },
			});
		} catch (error) {
			this.logger.warn(`과정 기록 실패 (${kind}): ${errorMessage(error)}`);
		}
	}

	/** 홈: 사건 목록, 마지막(또는 지금 도는) 수집과 다음 수집 시각 */
	async live(): Promise<PipelineLive> {
		if (!this.loaded) await this.load();
		return {
			...(await this.currentEvents()),
			arrivals: this.active('crawl')
				? [...this.incoming]
						.reverse()
						.slice(0, PIPELINE_LIMITS.arrivals)
						.map((item) => ({
							title: item.title,
							link: item.link,
							source: item.source ?? '',
							category: item.category ?? '',
							at: item.at.toISOString(),
						}))
				: [],
			crawl: this.runs.get('crawl') ?? null,
			next: this.nextTimes(),
		};
	}

	/** 만들어 둔 사건 목록. 처음이면 만들 때까지 기다리고, 오래됐으면 뒤에서 다시 만든다 */
	private async currentEvents() {
		if (!this.events) await this.rebuild();
		else if (Date.now() - this.events.at > PIPELINE_LIMITS.feedCacheMs) void this.rebuild();
		const hourly = hoursFrom(this.events?.hourly ?? [], this.events?.at ?? Date.now(), Date.now());
		const current = hourly[hourly.length - 1];
		for (const item of this.incoming) {
			const name = item.category || NO_CATEGORY;
			current[name] = (current[name] ?? 0) + 1;
		}
		return { events: this.events?.list ?? [], today: (this.events?.today ?? 0) + this.incoming.length, hourly };
	}

	/** 사건 목록 다시 만들기: 한 번에 하나만, 만드는 동안 또 부르면 끝난 뒤 한 번 더 */
	private rebuild(): Promise<void> {
		if (this.building) {
			this.dirty = true;
			return this.building;
		}
		this.building = (async () => {
			do {
				this.dirty = false;
				try {
					await this.build();
				} catch (error) {
					this.logger.warn(`실시간 사건 만들기 실패: ${errorMessage(error)}`);
				}
			} while (this.dirty);
		})().finally(() => {
			this.building = null;
		});
		return this.building;
	}

	private async build() {
		const at = Date.now();
		const [recent, today, hourly] = await Promise.all([this.recentItems(), this.countToday(), this.countHourly(at)]);
		const items = [...[...this.incoming].reverse(), ...recent];
		await this.embedMissing(items);
		this.events = { at, list: eventsOf(items, this.vectors), today, hourly };
	}

	/** 오늘(KST) 저장한 기사 수. 못 세면 0 */
	private async countToday() {
		if (!this.crawled) return 0;
		const { start, end } = kstDayRange(new Date(), new Date());
		try {
			return await this.crawled.countBetween(start, end);
		} catch {
			return 0;
		}
	}

	/** 최근 24시간, 한 시간 칸 · 분야마다 모은 기사 수 (오래된 것부터, 마지막이 now가 든 칸). 못 세면 모두 0 */
	private async countHourly(now: number) {
		const first = hourStart(now) - (PIPELINE_LIMITS.hours - 1) * HOUR_MS;
		const hourly = emptyHours();
		if (!this.crawled) return hourly;
		try {
			for (const { _id, count } of await this.crawled.countByHour(new Date(first))) {
				const i = Math.round((_id.hour - first) / HOUR_MS);
				const name = _id.category || NO_CATEGORY;
				if (i >= 0 && i < hourly.length) hourly[i][name] = (hourly[i][name] ?? 0) + count;
			}
		} catch {
			// 못 세면 비운 채로
		}
		return hourly;
	}

	/** 저장된 최근 기사 (최근 하루). 하루 안에 모은 것이 없으면(수집이 멈춤 등) 가장 최근 것으로: 칸이 비지 않게 */
	private async recentItems(): Promise<FeedSource[]> {
		if (!this.crawled) return [];
		const since = new Date(Date.now() - PIPELINE_LIMITS.feedHours * 60 * 60 * 1000);
		let rows = await this.crawled.findRecentForFeed(PIPELINE_LIMITS.feedSource, since);
		if (!rows.length) rows = await this.crawled.findRecentForFeed(PIPELINE_LIMITS.feedSource);
		return rows.map((row) => ({
			title: row.title,
			link: row.link,
			source: row.source,
			category: row.category?.at(-1),
			at: kstPublished(row.publishedAt) ?? row.createdAt,
			text: `${row.title}\n${row.lead ?? ''}`,
		}));
	}

	/** 아직 임베딩이 없는 기사만 계산해 기억한다. 못 하면 제목으로만 묶는다 */
	private async embedMissing(items: FeedSource[]) {
		const missing = items.filter((item) => !this.vectors.has(item.link));
		if (!missing.length) return;
		try {
			const vectors = await this.ai.embed(missing.map((item) => item.text));
			missing.forEach((item, i) => vectors[i] && this.vectors.set(item.link, vectors[i]));
		} catch (error) {
			this.logger.warn(`실시간 사건 임베딩 실패, 제목으로만 묶음: ${errorMessage(error)}`);
			return;
		}
		// 오래된 것부터 버린다 (Map은 넣은 순서)
		for (const link of this.vectors.keys()) {
			if (this.vectors.size <= PIPELINE_LIMITS.vectorCache) break;
			this.vectors.delete(link);
		}
	}

	private active(kind: PipelineKind) {
		const run = this.runs.get(kind);
		return run?.status === 'running' ? run : undefined;
	}

	/** 서버를 켠 뒤 처음 물을 때: 남겨 둔 마지막 결과 (메모리에 이미 도는 것이 있으면 그것) */
	private async load() {
		this.loaded = true;
		try {
			const rows = await this.prisma.pipelineSnapshot.findMany({ where: { kind: { in: KINDS } } });
			for (const row of rows) {
				const kind = row.kind as PipelineKind;
				if (!this.runs.has(kind)) this.runs.set(kind, row.data as unknown as PipelineRun);
			}
		} catch (error) {
			this.logger.warn(`과정 기록 읽기 실패: ${errorMessage(error)}`);
		}
	}
}
