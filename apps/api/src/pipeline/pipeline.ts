import type { PipelineEvent, PipelineKind, PipelineStep } from '@newpick/shared';
import { SAME_EVENT_EMBEDDING, cosine, titleSimilarity } from 'src/ai-summary/article-prep';

/** 홈 실시간 뉴스에 보이는 수 */
export const PIPELINE_LIMITS = {
	/** 실시간 사건: 읽어 올 최근 기사 수 · 이만큼 지난 기사는 빼기(시간) */
	feedSource: 160,
	feedHours: 24,
	/** 홈 보도 흐름: 최근 몇 시간을 한 시간 칸으로 셀지 */
	hours: 24,
	/** 보여 줄 사건 수: 여러 곳이 다룬 사건 · 한 곳만 다룬 기사 */
	events: 12,
	singles: 12,
	/** 이만큼 제목이 비슷하면 같은 사건 (뉴스레터 쓸 때 묶는 기준과 같음). 뜻(임베딩)은 SAME_EVENT_EMBEDDING */
	sameEvent: 0.25,
	/** 사건 목록을 다시 만드는 간격 (수집 중에는 분야를 읽을 때마다 · 끝나면 바로) */
	feedCacheMs: 60_000,
	/** 수집 중 보여 줄 방금 들어온 기사 수 */
	arrivals: 30,
	/** 기억해 둘 임베딩 수 (기사마다 한 번만 계산) */
	vectorCache: 1000,
};

/** 네이버 섹션 → 뉴픽 분야 (수집 중 들어오는 기사의 분야: 분야 고르기 전이라 섹션으로) */
export const SECTION_CATEGORY: Record<string, string> = {
	'100': '정치',
	'101': '경제',
	'102': '사회',
	'103': '생활',
	'104': '세계',
	'105': 'IT',
};

/** 단계 (처음에는 모두 기다림) */
export const PIPELINE_STEPS: Record<PipelineKind, Pick<PipelineStep, 'key' | 'label'>[]> = {
	crawl: [
		{ key: 'fetch', label: '기사 모으기' },
		{ key: 'classify', label: '분야 나누기' },
		{ key: 'cluster', label: '같은 사건 묶기' },
		{ key: 'breaking', label: '속보 판정' },
	],
};

/** 실시간 사건으로 묶을 기사 (수집 중 들어온 것 · 저장된 것). text: 임베딩에 넣을 글 (제목 + 본문 앞부분) */
export type FeedSource = {
	title: string;
	link: string;
	source?: string | null;
	category?: string;
	at: Date;
	text: string;
};

/** 네이버 보도 시각 '2026-11-24 10:12:33'(KST) → Date. 못 읽으면 null */
export function kstPublished(value?: string | null) {
	const match = value && /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(:\d{2})?/.exec(value);
	if (!match) return null;
	const date = new Date(`${match[1]}T${match[2]}${match[3] ?? ':00'}+09:00`);
	return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * 기사를 사건으로 묶는다 (union-find): 제목이 비슷하거나, 임베딩(vectors, 같은 링크 순서)이 있으면 뜻이 비슷한 기사끼리.
 * 뉴스레터 쓸 때 같은 사건을 묶는 기준과 같다. 같은 링크는 한 번만.
 * 여러 곳이 다룬 사건(보도한 언론사 수 많은 순 → 최근 보도 순) limit개, 한 곳만 다룬 기사(최근 순) singles개
 */
export function eventsOf(
	items: FeedSource[],
	vectors: Map<string, number[]> = new Map(),
	{ limit = PIPELINE_LIMITS.events, singles = PIPELINE_LIMITS.singles } = {},
): PipelineEvent[] {
	const seen = new Set<string>();
	const unique = items.filter((item) => item.title && !seen.has(item.link) && seen.add(item.link));
	const parent = unique.map((_, i) => i);
	const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
	for (let i = 0; i < unique.length; i++)
		for (let j = i + 1; j < unique.length; j++) {
			const a = vectors.get(unique[i].link);
			const b = vectors.get(unique[j].link);
			if (
				titleSimilarity(unique[i].title, unique[j].title) >= PIPELINE_LIMITS.sameEvent ||
				(a && b && cosine(a, b) >= SAME_EVENT_EMBEDDING)
			)
				parent[find(i)] = find(j);
		}
	const groups = new Map<number, FeedSource[]>();
	unique.forEach((item, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), item]));
	const events = [...groups.values()].map((group): PipelineEvent => {
		const sorted = [...group].sort((x, y) => x.at.getTime() - y.at.getTime());
		const lead = sorted[0];
		const categories = new Map<string, number>();
		for (const g of sorted) if (g.category) categories.set(g.category, (categories.get(g.category) ?? 0) + 1);
		return {
			id: lead.link,
			// 묶음 안에서 가장 많은 분야
			category: [...categories].sort((x, y) => y[1] - x[1])[0]?.[0] ?? '',
			at: sorted[sorted.length - 1].at.toISOString(),
			outlets: new Set(sorted.map((g) => g.source || g.link)).size,
			articles: sorted.map((g) => ({ title: g.title, link: g.link, source: g.source ?? '', at: g.at.toISOString() })),
		};
	});
	const recent = (x: PipelineEvent, y: PipelineEvent) => Date.parse(y.at) - Date.parse(x.at);
	const many = events
		.filter((e) => e.articles.length > 1)
		.sort((x, y) => y.outlets - x.outlets || recent(x, y))
		.slice(0, limit);
	const one = events
		.filter((e) => e.articles.length === 1)
		.sort(recent)
		.slice(0, singles);
	return [...many, ...one];
}
