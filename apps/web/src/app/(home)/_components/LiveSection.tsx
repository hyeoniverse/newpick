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

export type LiveStat = { label: string; value: string };

/**
 * 오른쪽 숫자 둘과 둥근 진행(0~1).
 * 수집 중: '수집 진행 3/6 분야' · '이번에 들어온 기사 42건', 진행은 수집 진행.
 * 수집 사이: '오늘 모은 기사 1,284건' · '다음 수집 23분 뒤'(예약이 꺼져 있으면 '마지막 수집 10:03'), 진행은 지난 수집부터 다음 수집까지 지난 만큼
 */
export function bandStatus(live: PipelineLive, now: number): { stats: LiveStat[]; progress: number } {
	const crawl = live.crawl;
	if (crawl?.status === 'running') {
		const fetch = crawl.steps.find((s) => s.key === 'fetch');
		const [done, total] = fetch?.progress ?? [0, 0];
		return {
			stats: [
				{ label: COPY.stat.progress, value: COPY.sections(done, total) },
				{ label: COPY.stat.fresh, value: COPY.count(fetch?.count ?? 0) },
			],
			progress: crawlProgress(crawl),
		};
	}
	const next = live.next.crawl ? Date.parse(live.next.crawl) : null;
	const last = crawl?.finishedAt ? Date.parse(crawl.finishedAt) : null;
	const progress = next && last && next > last ? Math.min(1, Math.max(0, (now - last) / (next - last))) : 0;
	const when: LiveStat | null = next
		? { label: COPY.stat.next, value: COPY.minutesLater(Math.max(1, Math.ceil((next - now) / MINUTE))) }
		: crawl?.finishedAt
			? { label: COPY.stat.last, value: clock(crawl.finishedAt) }
			: null;
	return { stats: [{ label: COPY.stat.today, value: COPY.count(live.today) }, ...(when ? [when] : [])], progress };
}

/** 둥근 진행 (0~1): 수집 중이면 빨강, 아니면 primary */
function Ring({ progress, running }: { progress: number; running: boolean }) {
	const r = 15;
	const length = 2 * Math.PI * r;
	return (
		<svg viewBox="0 0 36 36" className="size-9 shrink-0 -rotate-90" aria-hidden>
			<circle cx="18" cy="18" r={r} className="fill-none stroke-border" strokeWidth="3" />
			<circle
				cx="18"
				cy="18"
				r={r}
				className={cx(
					'fill-none [transition:stroke-dashoffset_1s_linear]',
					running ? 'stroke-error' : 'stroke-primary',
				)}
				strokeWidth="3"
				strokeLinecap="round"
				strokeDasharray={length}
				strokeDashoffset={length * (1 - progress)}
				data-live-progress={progress.toFixed(3)}
			/>
		</svg>
	);
}

/** 분야별 기사 수 (SECTIONS 순서): 수집 중이면 이번에 들어온 기사, 아니면 마지막 수집 */
export function sectionCounts(live: PipelineLive) {
	const counts = new Map<string, number>();
	if (isRunning(live)) for (const a of live.arrivals) counts.set(a.category, (counts.get(a.category) ?? 0) + 1);
	else for (const c of live.crawl?.categories ?? []) counts.set(c.name, c.count);
	return SECTIONS.map((name) => counts.get(name) ?? 0);
}

/**
 * 홈 실시간 뉴스 (오늘의 뉴스레터 바로 위): 수집 → 분류 → 뉴스를 파이프라인 그림으로 (LiveViz, 마지막 또는 지금 도는 수집의 실제 숫자).
 * 뉴스레터는 아침 한 번이라 그사이 이슈를 메운다. 바탕 없이 칸 너비를 다 쓴다.
 * - 왼쪽: LIVE(빨간 점에서 물결) · 큰 제목 · 한 줄 설명 (홈의 다른 칸 제목과 같은 짜임)
 * - 오른쪽: 둥근 진행(수집 중이면 진행, 아니면 다음 수집까지 지난 만큼. 예약이 꺼져 있으면 없음)과 숫자 둘 (bandStatus)
 * - 그림의 사건을 누르면 원문. 아직 기사가 없으면 그리지 않는다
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
	const { stats, progress } = bandStatus(data, now);

	return (
		// -mx-4 px-4 · -mt-3 pt-3: 펼쳐지며 나타날 때(InOut unroll) 칸 밖을 잘라 내므로, 칸을 넓혀 LIVE 점의 물결이 잘리지 않게 (안의 자리는 그대로)
		<section
			className="-mx-4 -mt-3 mb-40 flex flex-col gap-8 px-4 pt-3 mobile:mb-24 mobile:gap-6"
			data-track-section="home-live"
			aria-label={COPY.title}
			aria-busy={running}
		>
			<div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
				<div className="flex flex-col gap-1">
					{/* LIVE: 빨간 점에서 물결이 퍼진다 (수집 중이면 더 빨리) */}
					<span className="flex items-center gap-2 text-small font-bold tracking-[0.12em] text-error">
						<span className="relative flex size-2.5" aria-hidden>
							<span
								className={cx('np-live-ripple absolute inset-0 rounded-full bg-error', running && 'np-live-fast')}
							/>
							<span className="relative size-2.5 rounded-full bg-error" />
						</span>
						LIVE
					</span>
					<h2 className="m-0 text-[1.625rem] leading-tight font-bold mobile:text-[1.375rem]">{COPY.title}</h2>
					<p className="m-0 text-small text-sub-text">{running ? COPY.noteCrawling : COPY.note}</p>
				</div>
				{/* 오른쪽: 둥근 진행 + 숫자 둘 (바뀌면 읽어 준다) */}
				<div className="flex items-center gap-5" aria-live="polite">
					{(running || data.next.crawl) && <Ring progress={progress} running={running} />}
					{stats.map((stat, i) => (
						<div key={stat.label} className={cx('flex flex-col', i > 0 && 'border-l border-solid border-border pl-5')}>
							<span className="text-[0.75rem] text-sub-text">{stat.label}</span>
							<strong className="text-[1.25rem] leading-tight font-bold tabular-nums">{stat.value}</strong>
						</div>
					))}
				</div>
			</div>
			<PipelineViz
				counts={sectionCounts(data)}
				events={data.events}
				running={running}
				now={now}
				hourly={data.hourly ?? []}
			/>
		</section>
	);
}
