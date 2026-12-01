'use client';

import type { PipelineEvent } from '@newpick/shared';
import { useId } from 'react';
import { HOME } from '@/copy';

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
 * 사건을 누르면 대표 기사 원문 (새 창). 휴대폰은 좁아 그림은 수집 → 분류까지, 뉴스는 그 아래 카드 목록으로
 */
export default function PipelineViz({ counts, events, running }: PipelineVizProps) {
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
			<svg
				viewBox="0 0 360 300"
				className="np-live hidden h-auto w-full mobile:block"
				role="img"
				aria-label={COPY.vizPipeline}
			>
				<StageHead x={0} n={1} label={COPY.stages.collect} caption="" />
				<StageHead x={180} n={2} label={COPY.stages.classify} caption="" />
				{SECTIONS.map((name, i) => (
					<g key={name} data-section={name}>
						<Ribbon
							id={`${id}-m${i}`}
							d={`M124 ${MID} C 155 ${MID}, 150 ${binY(i)}, 180 ${binY(i)}`}
							color={sectionColor(i)}
							width={6}
						/>
						<Flow
							path={`${id}-m${i}`}
							dots={dotsFor(counts[i] ?? 0, max)}
							dur={dur}
							offset={i * 0.21}
							color={sectionColor(i)}
						/>
						<Bin x={180} y={binY(i)} width={180} name={name} count={counts[i] ?? 0} max={max} color={sectionColor(i)} />
					</g>
				))}
				<Source x={0} width={124} total={total} running={running} />
			</svg>
			<div className="np-live hidden flex-col gap-3 mobile:flex">
				<span className="flex items-center gap-2 font-bold">
					<span className="flex size-[22px] items-center justify-center rounded-full bg-primary text-[12px] text-background">
						3
					</span>
					{COPY.stages.news}
					<span className="text-[0.75rem] font-normal text-sub-text">{captions.news}</span>
				</span>
				<ul className="m-0 flex list-none flex-col gap-2 p-0">
					{top.map((event) => {
						const color = sectionColor(sectionOf(event.category));
						return (
							<li key={event.id} data-event={event.id}>
								<a
									href={event.articles[0].link}
									target="_blank"
									rel="noopener noreferrer"
									className="flex min-w-0 items-center gap-3 rounded-[10px] border-0 border-l-[5px] border-solid py-2.5 pr-2.5 pl-3 text-small text-text no-underline hover:underline"
									style={{ background: tint(color, 9), borderColor: color }}
								>
									<span className="truncate font-semi-bold">{event.articles[0].title}</span>
									<span
										className="ml-auto shrink-0 rounded-full px-2 py-0.5 text-[0.75rem] font-bold text-text"
										style={{ background: tint(color, 24) }}
									>
										{COPY.outlets(event.outlets)}
									</span>
								</a>
							</li>
						);
					})}
				</ul>
			</div>
		</>
	);
}
