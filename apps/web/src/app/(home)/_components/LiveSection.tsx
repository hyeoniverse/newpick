'use client';

import type { PipelineLive, PipelineRun } from '@newpick/shared';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/api/queryKeys';
import { fetchPipelineLive } from '@/api/edition';
import { HOME } from '@/copy';
import { cx } from '@/styles/tw';
import PipelineViz, { SECTIONS } from './LiveViz';

const COPY = HOME.live;
/** 수집이 도는 동안은 자주(분야를 읽을 때마다 기사가 늘어난다), 아닐 때는 가끔 (다음 수집이 시작됐는지 알 만큼) */
const RUNNING_POLL = 4000;
const IDLE_POLL = 60_000;
/** 남은 시간 · 진행선을 다시 그리는 간격 */
const TICK_MS = 30_000;
const MINUTE = 60_000;

const isRunning = (live?: PipelineLive | null) => live?.crawl?.status === 'running';

const KST = 'Asia/Seoul';
/** '12:03' (KST) */
const clock = (iso: string) =>
	new Intl.DateTimeFormat('ko-KR', { timeZone: KST, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
		new Date(iso),
	);
const fraction = (progress?: [number, number]) => (progress?.[1] ? progress[0] / progress[1] : 0);

/** 수집 진행 (0~1): 모으기가 대부분, 그다음 분야 나누기, 묶기 · 속보 판정은 짧다 */
export function crawlProgress(run: PipelineRun) {
	const step = (key: string) => run.steps.find((s) => s.key === key);
	const done = (key: string) => step(key)?.state === 'done';
	const fetch = done('fetch') ? 1 : fraction(step('fetch')?.progress);
	const classify = done('classify') ? 1 : fraction(step('classify')?.progress);
	return Math.min(1, fetch * 0.6 + classify * 0.3 + (done('cluster') ? 0.05 : 0) + (done('breaking') ? 0.05 : 0));
}

/** 다음 수집까지 남은 시간, 없으면 마지막 수집 시각 */
function untilNext(next: number | null, finishedAt: string | null | undefined, now: number) {
	if (next) return COPY.nextIn(Math.max(1, Math.ceil((next - now) / MINUTE)));
	return finishedAt ? COPY.lastCrawl(clock(finishedAt)) : '';
}

/**
 * 오른쪽 위 상태와 진행선(0~1). 수집 중: 'n/6 분야 · 새 기사 n건'과 진행.
 * 수집 사이: '오늘 n건 · 다음 수집까지 n분'과 지난 수집부터 다음 수집까지 지난 만큼
 */
export function bandStatus(live: PipelineLive, now: number) {
	const crawl = live.crawl;
	if (crawl?.status === 'running') {
		const fetch = crawl.steps.find((s) => s.key === 'fetch');
		const [done, total] = fetch?.progress ?? [0, 0];
		return {
			status: [COPY.sections(done, total), COPY.newArticles(fetch?.count ?? 0)],
			progress: crawlProgress(crawl),
		};
	}
	const next = live.next.crawl ? Date.parse(live.next.crawl) : null;
	const last = crawl?.finishedAt ? Date.parse(crawl.finishedAt) : null;
	const progress = next && last && next > last ? Math.min(1, Math.max(0, (now - last) / (next - last))) : 0;
	return { status: [COPY.today(live.today), untilNext(next, crawl?.finishedAt, now)].filter(Boolean), progress };
}

/** 분야별 기사 수 (SECTIONS 순서): 수집 중이면 이번에 들어온 기사, 아니면 마지막 수집 */
export function sectionCounts(live: PipelineLive) {
	const counts = new Map<string, number>();
	if (isRunning(live)) for (const a of live.arrivals) counts.set(a.category, (counts.get(a.category) ?? 0) + 1);
	else for (const c of live.crawl?.categories ?? []) counts.set(c.name, c.count);
	return SECTIONS.map((name) => counts.get(name) ?? 0);
}

/**
 * 홈 실시간 뉴스 (체험하기 바로 아래): 수집 → 분류 → 뉴스를 파이프라인 그림으로 (LiveViz, 마지막 또는 지금 도는 수집의 실제 숫자).
 * 뉴스레터는 아침 한 번이라 그사이 이슈를 메운다. 바탕 없이 칸 너비를 다 쓴다.
 * - 위 한 줄: LIVE · 실시간 뉴스(수집 중이면 '수집 중'), 오른쪽에 '오늘 n건 · 다음 수집까지 n분' 또는 '3/6 분야 · 새 기사 42건'
 * - 그 아래 얇은 선: 수집 중이면 포인트 색으로 진행만큼, 아니면 다음 수집까지 지난 만큼
 * - 그림의 사건 제목을 누르면 원문. 아직 기사가 없으면 그리지 않는다
 */
export default function LiveSection() {
	const { data } = useQuery({
		queryKey: queryKeys.pipelineLive,
		queryFn: fetchPipelineLive,
		refetchInterval: (query) => (isRunning(query.state.data) ? RUNNING_POLL : IDLE_POLL),
	});
	const [now, setNow] = useState(() => Date.now());

	useEffect(() => {
		const timer = window.setInterval(() => setNow(Date.now()), TICK_MS);
		return () => window.clearInterval(timer);
	}, []);
	useEffect(() => setNow(Date.now()), [data]);

	if (!data?.events.length) return null;
	const running = isRunning(data);
	const { status, progress } = bandStatus(data, now);

	return (
		<section
			className="mb-40 flex flex-col gap-4 mobile:mb-24"
			data-track-section="home-live"
			aria-label={COPY.title}
			aria-busy={running}
		>
			<div className="flex flex-col gap-2">
				<div className="flex flex-wrap items-center gap-x-4 gap-y-1">
					<div className="flex items-center gap-2 font-bold">
						<span
							className={cx('np-breaking-dot size-2 rounded-full bg-primary', running && 'np-live-fast')}
							aria-hidden
						/>
						<span className="tracking-[0.08em] text-primary">LIVE</span>
						<span>{running ? COPY.crawling : COPY.title}</span>
					</div>
					{status.length > 0 && (
						<span className="ml-auto text-small text-sub-text tabular-nums" aria-live="polite">
							{status.join(' · ')}
						</span>
					)}
				</div>
				{/* 수집 중이면 진행, 아니면 다음 수집까지 지난 만큼 */}
				<span className="relative h-0.5 overflow-hidden rounded-full bg-border" aria-hidden>
					<span
						className={cx(
							'absolute inset-y-0 left-0 rounded-full [transition:width_1s_linear]',
							running ? 'bg-primary' : 'bg-sub-text',
						)}
						style={{ width: `${progress * 100}%` }}
						data-live-progress
					/>
				</span>
			</div>
			<PipelineViz counts={sectionCounts(data)} events={data.events} running={running} />
		</section>
	);
}
