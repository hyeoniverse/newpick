'use client';

import type { PipelineEvent } from '@newpick/shared';
import { useEffect, useId, useState } from 'react';
import { HOME } from '@/copy';
import { cx } from '@/styles/tw';

const COPY = HOME.live;

/** 네이버 뉴스 섹션 순서 (수집하는 차례) */
export const SECTIONS = ['정치', '경제', '사회', '생활', '세계', 'IT'];

export type PipelineVizProps = {
	/** 분야별 기사 수 (SECTIONS 순서) */
	counts: number[];
	/** 많이 다룬 사건부터 */
	events: PipelineEvent[];
	/** 수집 중이면 점이 더 빠르게 흐른다 */
	running: boolean;
	/** 'n분 전'을 셀 기준 (ms) */
	now: number;
	/** 최근 24시간, 한 시간마다 모은 기사 수를 분야별로 (오래된 것부터, 마지막이 지금이 든 시간) */
	hourly: Record<string, number>[];
};

/** 점 하나가 선을 다 지나는 시간 (초): 수집 중에는 빠르게 */
export const flowSeconds = (running: boolean) => (running ? 1.4 : 3.2);
/** 분야마다 흐르는 점 수: 가장 많은 분야가 5개, 적어도 1개 */
export const dotsFor = (count: number, max: number) =>
	Math.max(1, Math.min(5, Math.ceil((count / Math.max(1, max)) * 5)));
/** 뉴스로 보여 줄 사건 수 (여러 곳이 다룬 것만) */
export const EVENTS = 5;
/** 사건 제목 글자 수 (PC 그림 오른쪽 카드) */
const LABEL = 25;

/** n자로 자르고 … (자른 끝에 남은 … · 마침표 · 따옴표는 겹치지 않게 뺀다) */
const cut = (text: string, n: number) =>
	text.length > n ? `${text.slice(0, n).replace(/[\s.…·,'"‘’“”]+$/, '')}…` : text;

/** 분야 색 (home.css .np-live의 --np-live-0~5, SECTIONS 순서). 모르는 분야는 primary */
export const sectionColor = (i: number) =>
	i >= 0 && i < SECTIONS.length ? `var(--np-live-${i})` : 'var(--color-primary)';
/** 분야 색을 옅게 (카드 · 칸 바탕) */
const tint = (color: string, percent: number) => `color-mix(in srgb, ${color} ${percent}%, transparent)`;

// PC 그림 1000 × 300: 수집 x 20~200 · 분류 x 340~510 · 뉴스 x 600~990. 가운데 높이 166
const MID = 166;
const binY = (i: number) => MID - 100 + i * 40;
const eventY = (j: number, n: number) => MID + (j - (n - 1) / 2) * 50;

/**
 * 선(path)을 따라 계속 흐르는 점들 (SVG animateMotion). 움직임 줄이기 설정이면 CSS가 숨긴다 (home.css .np-flow-dot).
 * 시작을 음수로 둬 처음부터 선 위에 흩어져 있게 한다 (양수면 시작 전까지 점이 그림 왼쪽 위 (0, 0)에 머문다)
 */
function Flow({
	path,
	dots,
	dur,
	offset,
	color,
}: {
	path: string;
	dots: number;
	dur: number;
	offset: number;
	color: string;
}) {
	return Array.from({ length: dots }, (_, k) => (
		<circle key={k} r="4.5" className="np-flow-dot stroke-background" strokeWidth="1.5" style={{ fill: color }}>
			<animateMotion dur={`${dur}s`} begin={`-${((k / dots) * dur + offset).toFixed(2)}s`} repeatCount="indefinite">
				<mpath href={`#${path}`} />
			</animateMotion>
		</circle>
	));
}

/** 흐름선: 분야 색의 굵고 옅은 띠 */
function Ribbon({ id, d, color, width }: { id: string; d: string; color: string; width: number }) {
	return (
		<path
			id={id}
			d={d}
			className="fill-none"
			style={{ stroke: tint(color, 22) }}
			strokeWidth={width}
			strokeLinecap="round"
		/>
	);
}

/** 단계 머리말: 번호 동그라미 + 이름 + 한 줄 (몇 건 · 몇 개) */
function StageHead({ x, n, label, caption }: { x: number; n: number; label: string; caption: string }) {
	return (
		<g data-stage={label}>
			<circle cx={x + 11} cy="18" r="11" className="fill-primary" />
			<text x={x + 11} y="22.5" textAnchor="middle" className="fill-background text-[12px] font-bold">
				{n}
			</text>
			<text x={x + 30} y="23.5" className="fill-current text-[15px] font-bold">
				{label}
			</text>
			<text x={x + 30 + label.length * 16 + 6} y="23" className="fill-current text-[12px] opacity-55">
				{caption}
			</text>
		</g>
	);
}

/** 1 수집: 네이버 뉴스 상자 (primary로 채움, 이번에 모은 새 기사 수를 크게). 오른쪽 끝에서 물결이 퍼진다 */
function Source({ x, width, total, running }: { x: number; width: number; total: number; running: boolean }) {
	const y = MID - 58;
	const pulse = running ? '0.9s' : '1.8s';
	return (
		<g data-source>
			<rect x={x} y={y} width={width} height="116" rx="18" className="fill-primary" />
			<text x={x + 20} y={y + 32} className="fill-background text-[13px] font-semibold opacity-80">
				{COPY.vizSource}
			</text>
			<text x={x + 20} y={y + 76} className="fill-background text-[34px] font-bold">
				{total.toLocaleString()}
				<tspan dx="4" className="text-[15px]">
					{COPY.unit}
				</tspan>
			</text>
			<text x={x + 20} y={y + 98} className="fill-background text-[12px] opacity-80">
				{COPY.newArticles}
			</text>
			<circle cx={x + width} cy={MID} r="7" className="np-flow-dot fill-primary">
				<animate attributeName="r" values="7;20" dur={pulse} repeatCount="indefinite" />
				<animate attributeName="opacity" values="0.45;0" dur={pulse} repeatCount="indefinite" />
			</circle>
			<circle cx={x + width} cy={MID} r="7" className="fill-primary stroke-background" strokeWidth="3" />
		</g>
	);
}

/** 2 분류: 분야 칸 하나 (옅은 분야 색 알약 안에 기사 수만큼 차는 막대 · 분야 색 점 · 이름 · 수) */
function Bin({
	x,
	y,
	width,
	name,
	count,
	max,
	color,
}: {
	x: number;
	y: number;
	width: number;
	name: string;
	count: number;
	max: number;
	color: string;
}) {
	const fill = Math.max(30, width * (count / Math.max(1, max)));
	return (
		<g>
			<rect x={x} y={y - 15} width={width} height="30" rx="15" style={{ fill: tint(color, 10) }} />
			<rect x={x} y={y - 15} width={fill} height="30" rx="15" style={{ fill: tint(color, 26) }} />
			<circle cx={x + 15} cy={y} r="5" style={{ fill: color }} />
			<text x={x + 28} y={y + 4.5} className="fill-current text-[13px] font-bold">
				{name}
			</text>
			<text x={x + width - 14} y={y + 4.5} textAnchor="end" className="fill-current text-[13px] font-bold">
				{count.toLocaleString()}
			</text>
		</g>
	);
}

/** 3 뉴스: 사건 카드 하나 (옅은 분야 색 바탕 · 왼쪽 안쪽 색 막대 · 제목 · 언론사 수 배지, 누르면 원문. 올리면 바탕이 조금 진해진다) */
function EventCard({
	x,
	y,
	width,
	event,
	color,
}: {
	x: number;
	y: number;
	width: number;
	event: PipelineEvent;
	color: string;
}) {
	const lead = event.articles[0];
	const badge = 46;
	return (
		<a href={lead.link} target="_blank" rel="noopener noreferrer" className="group" data-event={event.id}>
			<title>{lead.title}</title>
			<rect x={x} y={y - 20} width={width} height="40" rx="10" style={{ fill: tint(color, 9) }} />
			<rect
				x={x}
				y={y - 20}
				width={width}
				height="40"
				rx="10"
				className="opacity-0 transition-opacity group-hover:opacity-100"
				style={{ fill: tint(color, 10) }}
			/>
			<rect x={x + 7} y={y - 12} width="4" height="24" rx="2" style={{ fill: color }} />
			<text x={x + 18} y={y + 4.5} className="fill-current text-[13.5px] font-semibold group-hover:underline">
				{cut(lead.title, LABEL)}
			</text>
			<rect x={x + width - badge - 10} y={y - 11} width={badge} height="22" rx="11" style={{ fill: tint(color, 24) }} />
			<text x={x + width - badge / 2 - 10} y={y + 4} textAnchor="middle" className="fill-current text-[12px] font-bold">
				{COPY.outlets(event.outlets)}
			</text>
		</a>
	);
}

/**
 * 수집하는 모습 (홈 실시간 뉴스): 1 수집 → 2 분류 → 3 뉴스 세 단계.
 * 네이버 뉴스 상자(새 기사 수)에서 기사 점이 6개 분야 칸으로 흘러 들어가고(분야마다 기사 수만큼 많이),
 * 분야 칸에서 그 분야의 사건 카드(많이 다룬 사건 5개, 'n곳')로 흘러 나간다. 숫자는 마지막(또는 지금 도는) 수집의 실제 값.
 * 단계는 색을 채운 상자 · 알약 · 카드로, 흐름선은 분야 색의 굵은 띠로 그린다.
 * 사건을 누르면 대표 기사 원문 (새 창). 휴대폰은 그림 없이 NOW 카드 · 보도 흐름 막대 (MobileViz)
 */
export default function PipelineViz({ counts, events, running, now, hourly }: PipelineVizProps) {
	const id = useId().replaceAll(':', '');
	const dur = flowSeconds(running);
	const max = Math.max(1, ...counts);
	const total = counts.reduce((sum, n) => sum + n, 0);
	const grouped = events.filter((e) => e.outlets > 1);
	const top = grouped.slice(0, EVENTS);
	const sectionOf = (category: string) => Math.max(0, SECTIONS.indexOf(category));
	const captions = {
		classify: COPY.sectionCount(SECTIONS.length),
		news: COPY.eventCount(grouped.length),
	};

	return (
		<>
			<svg
				viewBox="0 0 1000 300"
				className="np-live h-auto w-full mobile:hidden"
				role="img"
				aria-label={COPY.vizPipeline}
			>
				<StageHead x={20} n={1} label={COPY.stages.collect} caption="" />
				<StageHead x={340} n={2} label={COPY.stages.classify} caption={captions.classify} />
				<StageHead x={600} n={3} label={COPY.stages.news} caption={captions.news} />
				{SECTIONS.map((name, i) => (
					<g key={name} data-section={name}>
						<Ribbon
							id={`${id}-c${i}`}
							d={`M200 ${MID} C 275 ${MID}, 265 ${binY(i)}, 340 ${binY(i)}`}
							color={sectionColor(i)}
							width={8}
						/>
						<Flow
							path={`${id}-c${i}`}
							dots={dotsFor(counts[i] ?? 0, max)}
							dur={dur}
							offset={i * 0.21}
							color={sectionColor(i)}
						/>
						<Bin x={340} y={binY(i)} width={170} name={name} count={counts[i] ?? 0} max={max} color={sectionColor(i)} />
					</g>
				))}
				{top.map((event, j) => {
					const section = sectionOf(event.category);
					const from = binY(section);
					const to = eventY(j, top.length);
					const color = sectionColor(section);
					return (
						<g key={event.id}>
							<Ribbon
								id={`${id}-n${j}`}
								d={`M510 ${from} C 555 ${from}, 555 ${to}, 600 ${to}`}
								color={color}
								width={5}
							/>
							<Flow path={`${id}-n${j}`} dots={2} dur={dur} offset={j * 0.33} color={color} />
							<EventCard x={600} y={to} width={390} event={event} color={color} />
						</g>
					);
				})}
				<Source x={20} width={180} total={total} running={running} />
			</svg>
			<MobileViz counts={counts} events={events} now={now} hourly={hourly} />
		</>
	);
}

/** 휴대폰 자막: 한 기사를 보여 주는 시간 (ms) · 돌려 보는 기사 수 */
export const TICK_MS = 4000;
const TICKER = 8;
/** 휴대폰 수집 흐름: 막대 수(한 시간씩, 수집이 매시 한 번이라). 24 × 1시간 = 최근 하루 */
export const BUCKETS = 24;
const HOUR_MS = 60 * 60_000;

/** '방금' · 'n분 전' · 'n시간 전' */
export function ago(at: string, now: number) {
	const minutes = Math.floor((now - Date.parse(at)) / 60_000);
	if (minutes < 1) return COPY.ago.now;
	if (minutes < 60) return COPY.ago.minutes(minutes);
	return COPY.ago.hours(Math.floor(minutes / 60));
}

/** 사건들의 기사를 새것부터 (같은 링크는 한 번), 사건의 분야를 붙여서 */
function articlesOf(events: PipelineEvent[]) {
	const seen = new Set<string>();
	return events
		.flatMap((event) => event.articles.map((article) => ({ ...article, category: event.category })))
		.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
		.filter((a) => !seen.has(a.link) && seen.add(a.link));
}

/** 자막에 돌려 보여 줄 기사: 새것부터 n개 */
export const tickerItems = (events: PipelineEvent[], n = TICKER) => articlesOf(events).slice(0, n);

/**
 * 수집 흐름: 한 시간 칸(정시에 맞춤) BUCKETS개, 오래된 것부터 (마지막이 지금이 든 시간).
 * 칸마다 시작 시각(ms), 분야별 수(SECTIONS 순서, 그 밖의 분야는 맨 끝 하나로)와 합 (API가 센 것. 모자라면 앞을 빈 칸으로)
 */
export function activity(hourly: Record<string, number>[], now: number) {
	const current = now - (now % HOUR_MS);
	const hours = [
		...Array.from({ length: Math.max(0, BUCKETS - hourly.length) }, () => ({})),
		...hourly.slice(-BUCKETS),
	];
	return hours.map((hour: Record<string, number>, b) => {
		const parts = SECTIONS.map((name) => hour[name] ?? 0);
		const other = Object.entries(hour).reduce((sum, [name, n]) => (SECTIONS.includes(name) ? sum : sum + n), 0);
		const all = [...parts, other];
		return { start: current - (BUCKETS - 1 - b) * HOUR_MS, parts: all, count: all.reduce((a, n) => a + n, 0) };
	});
}

/** 'HH:MM' (KST) */
const clockOf = (ms: number) =>
	new Intl.DateTimeFormat('ko-KR', {
		timeZone: 'Asia/Seoul',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
	}).format(ms);
/** 시각 글자: 3시간마다 (칸 경계마다 눈금, 그중 3시간 경계에 시각. KST는 UTC+9라 UTC 시로 나눠도 같다) */
const TICK_EVERY = 3;

/**
 * NOW: 새 기사 하나 (분야 · 언론사 · 언제, 두 줄 제목). 몇 초마다 다음 기사가 아래에서 올라오고,
 * 아래 가는 선이 다음 기사까지 분야 색으로 차오른다. 누르면 원문
 */
function NowCard({ events, now }: { events: PipelineEvent[]; now: number }) {
	const items = tickerItems(events);
	const [index, setIndex] = useState(0);
	useEffect(() => {
		if (items.length < 2) return;
		const timer = window.setInterval(() => setIndex((i) => i + 1), TICK_MS);
		return () => window.clearInterval(timer);
	}, [items.length]);
	if (!items.length) return null;
	const item = items[index % items.length];
	const color = sectionColor(SECTIONS.indexOf(item.category));
	return (
		<a
			href={item.link}
			target="_blank"
			rel="noopener noreferrer"
			className="flex flex-col gap-2 text-text no-underline"
			data-ticker
		>
			<span className="flex items-center gap-2 text-[0.75rem]">
				<span className="font-bold tracking-[0.12em] text-text">{COPY.ticker}</span>
				<span key={`${item.link}-meta`} className="np-live-tick flex min-w-0 items-center gap-1.5 text-sub-text">
					<span className="shrink-0 font-bold" style={{ color }}>
						{item.category}
					</span>
					<span className="truncate">{[item.source, ago(item.at, now)].filter(Boolean).join(' · ')}</span>
				</span>
				<span className="ml-auto shrink-0 text-sub-text tabular-nums">
					{(index % items.length) + 1} / {items.length}
				</span>
			</span>
			<strong
				key={item.link}
				className="np-live-tick line-clamp-2 min-h-[2.75em] text-[1.0625rem] leading-snug font-bold break-keep"
			>
				{item.title}
			</strong>
			{/* 다음 기사까지: 가는 선이 차오른다 */}
			<span className="relative h-0.5 overflow-hidden rounded-full bg-border" aria-hidden>
				{items.length > 1 && (
					<span
						key={`${index}-bar`}
						className="np-flow-dot np-live-progress absolute inset-y-0 left-0 rounded-full"
						style={{ background: color, animationDuration: `${TICK_MS}ms` }}
					/>
				)}
			</span>
		</a>
	);
}

/**
 * 수집 흐름 (최근 24시간): 한 시간 막대(= 수집 한 번)가 왼쪽(오래됨)에서 오른쪽(지금)으로. 막대는 분야 색을 아래부터
 * 정치 · 경제 … 순으로 쌓는다(그 밖은 회색). 지금 칸은 깜빡이며 위에 빨간 건수 (이번 시간 수집 전이라 0건이면 바닥에 짧은 빨강).
 * 아래에 시각 눈금 (칸마다 눈금, 3시간마다 시각, 지금 칸 아래 '지금'), 그 아래 분야별 수 (마지막 수집)
 */
function Activity({ hourly, now, counts }: { hourly: Record<string, number>[]; now: number; counts: number[] }) {
	const bars = activity(hourly, now);
	const max = Math.max(1, ...bars.map((bar) => bar.count));
	const last = bars.length - 1;
	return (
		<div className="flex flex-col gap-3" data-activity>
			<span className="flex items-baseline justify-between text-[0.75rem] text-sub-text">
				{COPY.activity}
				<span>{COPY.perBar}</span>
			</span>
			<div>
				<div className="flex h-16 items-end gap-0.5 border-0 border-b border-solid border-border" aria-hidden>
					{bars.map((bar, b) => {
						const height = bar.count ? `${Math.max(6, (bar.count / max) * (b === last ? 72 : 88))}%` : '4px';
						return (
							<span key={bar.start} className="relative flex h-full flex-1 items-end" data-bar={bar.count}>
								{/* 지금 칸의 건수: 막대 바로 위 */}
								{b === last && bar.count > 0 && (
									<span
										className="absolute left-1/2 mb-0.5 -translate-x-1/2 text-[0.6875rem] leading-none font-bold whitespace-nowrap text-error tabular-nums"
										style={{ bottom: height }}
									>
										{bar.count}
									</span>
								)}
								{bar.count > 0 ? (
									<span
										className={cx(
											'flex w-full flex-col-reverse overflow-hidden rounded-t-xs',
											b === last && 'np-live-blink',
										)}
										style={{ height }}
									>
										{bar.parts.map((n, i) =>
											n ? (
												<span
													key={i}
													className={cx('w-full', i === SECTIONS.length && 'bg-border')}
													style={{ flexGrow: n, background: i < SECTIONS.length ? sectionColor(i) : undefined }}
												/>
											) : null,
										)}
									</span>
								) : (
									b === last && <span className="np-live-blink h-1 w-full rounded-t-xs bg-error" />
								)}
							</span>
						);
					})}
				</div>
				{/* 막대와 같은 칸 · 같은 간격: 칸이 시작하는 경계(간격의 가운데)마다 눈금, 3시간 경계에 시각 (칸 밖으로 나가는 맨 앞 두 칸 · '지금'과 겹치는 끝 두 칸은 뺀다). 지금 칸 아래에는 '지금' */}
				<div className="flex h-6 gap-0.5 text-[0.6875rem] text-sub-text tabular-nums" aria-hidden>
					{bars.map((bar, b) => {
						const labeled = b > 1 && b < last - 1 && new Date(bar.start).getUTCHours() % TICK_EVERY === 0;
						return (
							<span key={bar.start} className="relative flex-1" data-tick={labeled ? clockOf(bar.start) : undefined}>
								{b > 0 && (
									<span
										className={cx('absolute top-0 left-[-1.5px] w-px', labeled ? 'h-1.5 bg-sub-text' : 'h-1 bg-border')}
									/>
								)}
								{labeled && (
									<span className={cx('absolute top-2 leading-none whitespace-nowrap', '-left-px -translate-x-1/2')}>
										{clockOf(bar.start)}
									</span>
								)}
								{b === last && (
									<span className="absolute top-2 left-1/2 -translate-x-1/2 leading-none font-bold whitespace-nowrap text-error">
										{COPY.nowLabel}
									</span>
								)}
							</span>
						);
					})}
				</div>
			</div>
			<ul className="m-0 flex list-none justify-between gap-x-2 p-0 text-[0.75rem]">
				{SECTIONS.map((name, i) => (
					<li key={name} className="flex items-center gap-1 whitespace-nowrap" data-section={name}>
						<span className="size-2 shrink-0 rounded-full" style={{ background: sectionColor(i) }} aria-hidden />
						<span className="font-semi-bold">{name}</span>
						<span className="text-sub-text tabular-nums">{(counts[i] ?? 0).toLocaleString()}</span>
					</li>
				))}
			</ul>
		</div>
	);
}

/**
 * 휴대폰: 그림 대신 짧게, 대신 살아 움직이게.
 * NOW 카드(새 기사가 몇 초마다 바뀜) → 수집 흐름(최근 24시간, 한 시간마다 모은 기사 수) + 분야별 수(마지막 수집)
 */
function MobileViz({ counts, events, now, hourly }: Pick<PipelineVizProps, 'counts' | 'events' | 'now' | 'hourly'>) {
	return (
		<div className="np-live hidden flex-col gap-5 mobile:flex" role="group" aria-label={COPY.vizPipeline}>
			<NowCard events={events} now={now} />
			<Activity hourly={hourly} now={now} counts={counts} />
		</div>
	);
}
