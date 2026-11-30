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
const EVENTS = 4;
/** 사건 제목 글자 수 (PC 그림 오른쪽) */
const LABEL = 24;

const cut = (text: string, n: number) => (text.length > n ? `${text.slice(0, n)}…` : text);

/** 분야 색 (home.css .np-live의 --np-live-0~5, SECTIONS 순서). 모르는 분야는 primary */
export const sectionColor = (i: number) =>
	i >= 0 && i < SECTIONS.length ? `var(--np-live-${i})` : 'var(--color-primary)';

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
		<circle key={k} r="3.5" className="np-flow-dot" style={{ fill: color }}>
			<animateMotion dur={`${dur}s`} begin={`-${((k / dots) * dur + offset).toFixed(2)}s`} repeatCount="indefinite">
				<mpath href={`#${path}`} />
			</animateMotion>
		</circle>
	));
}

/** 선 (분야 색으로 옅게) */
function Line({ id, d, color }: { id: string; d: string; color: string }) {
	return <path id={id} d={d} className="fill-none opacity-25" style={{ stroke: color }} strokeWidth="2" />;
}

/** 단계 머리말: 번호 동그라미 + 이름 */
function StageHead({ x, n, label }: { x: number; n: number; label: string }) {
	return (
		<g data-stage={label}>
			<circle cx={x} cy="14" r="9" className="fill-primary" />
			<text x={x} y="18" textAnchor="middle" className="fill-[#ffffff] text-[11px] font-bold">
				{n}
			</text>
			<text x={x + 15} y="19" className="fill-current text-[14px] font-bold">
				{label}
			</text>
		</g>
	);
}

/** 단계 사이 화살표 */
function Arrow({ x }: { x: number }) {
	return (
		<path
			d={`M${x - 14} 14 L${x + 10} 14 M${x + 4} 9 L${x + 10} 14 L${x + 4} 19`}
			className="fill-none stroke-current opacity-30"
			strokeWidth="1.5"
		/>
	);
}

/** 1 수집: 네이버 뉴스 상자 (이번에 모은 새 기사 수) */
function Source({ x, y, width, total }: { x: number; y: number; width: number; total: number }) {
	return (
		<g data-source>
			<rect x={x} y={y} width={width} height="64" rx="12" className="fill-primary opacity-[0.08]" />
			<rect
				x={x}
				y={y}
				width={width}
				height="64"
				rx="12"
				className="fill-none stroke-primary opacity-40"
				strokeWidth="1.5"
			/>
			<text x={x + width / 2} y={y + 27} textAnchor="middle" className="fill-current text-[13px] font-semibold">
				{COPY.vizSource}
			</text>
			<text x={x + width / 2} y={y + 48} textAnchor="middle" className="fill-primary text-[15px] font-bold">
				{COPY.newArticles(total)}
			</text>
		</g>
	);
}

/** 2 분류: 분야 칸 하나 (분야 색 점 · 이름 · 막대 · 수) */
function Bin({
	x,
	y,
	name,
	count,
	max,
	color,
}: {
	x: number;
	y: number;
	name: string;
	count: number;
	max: number;
	color: string;
}) {
	return (
		<g>
			<circle cx={x + 4} cy={y} r="4" style={{ fill: color }} />
			<text x={x + 14} y={y + 4} className="fill-current text-[13px] font-semibold">
				{name}
			</text>
			<rect x={x + 54} y={y - 4} width="64" height="8" rx="4" className="opacity-15" style={{ fill: color }} />
			<rect x={x + 54} y={y - 4} width={64 * (count / Math.max(1, max))} height="8" rx="4" style={{ fill: color }} />
			<text x={x + 126} y={y + 4} className="fill-current text-[12px] opacity-60">
				{count.toLocaleString()}
			</text>
		</g>
	);
}

/** 3 뉴스: 사건 하나 (분야 색으로 언론사 수만큼 점 · 제목 · n곳, 누르면 원문) */
function EventRow({ x, y, event, color }: { x: number; y: number; event: PipelineEvent; color: string }) {
	const dots = Math.min(event.outlets, 8);
	const lead = event.articles[0];
	return (
		<g data-event={event.id}>
			{Array.from({ length: dots }, (_, k) => (
				<circle key={k} cx={x + k * 9} cy={y} r="3.5" style={{ fill: color }} />
			))}
			<a href={lead.link} target="_blank" rel="noopener noreferrer" className="hover:underline">
				<title>{lead.title}</title>
				<text x={x + dots * 9 + 6} y={y + 4} className="fill-current text-[13px] font-semibold">
					{cut(lead.title, LABEL)}
					<tspan className="fill-current opacity-50" dx="6">
						{COPY.outlets(event.outlets)}
					</tspan>
				</text>
			</a>
		</g>
	);
}

/**
 * 수집하는 모습 (홈 실시간 뉴스): 1 수집 → 2 분류 → 3 뉴스 세 단계.
 * 네이버 뉴스 상자(새 기사 수)에서 기사 점이 6개 분야 칸으로 흘러 들어가고(분야마다 기사 수만큼 많이),
 * 분야 칸에서 그 분야의 사건(많이 다룬 사건 4개, 언론사 수만큼 점 · 'n곳')으로 흘러 나간다. 숫자는 마지막(또는 지금 도는) 수집의 실제 값.
 * 사건 제목을 누르면 대표 기사 원문 (새 창). 휴대폰은 좁아 그림은 수집 → 분류까지, 뉴스는 그 아래 목록으로
 */
export default function PipelineViz({ counts, events, running }: PipelineVizProps) {
	const id = useId().replaceAll(':', '');
	const dur = flowSeconds(running);
	const max = Math.max(1, ...counts);
	const total = counts.reduce((sum, n) => sum + n, 0);
	const top = events.filter((e) => e.outlets > 1).slice(0, EVENTS);
	const sectionOf = (category: string) => Math.max(0, SECTIONS.indexOf(category));

	// PC 1000 × 250: 수집 x 30~200 · 분류 x 340~490 · 뉴스 x 606~
	const binY = (i: number) => 58 + i * 34;
	const eventY = (j: number) => 143 + (j - (top.length - 1) / 2) * 44;

	return (
		<>
			<svg
				viewBox="0 0 1000 250"
				className="np-live h-auto w-full mobile:hidden"
				role="img"
				aria-label={COPY.vizPipeline}
			>
				<StageHead x={30} n={1} label={COPY.stages.collect} />
				<Arrow x={265} />
				<StageHead x={340} n={2} label={COPY.stages.classify} />
				<Arrow x={555} />
				<StageHead x={606} n={3} label={COPY.stages.news} />
				<Source x={30} y={111} width={170} total={total} />
				{SECTIONS.map((name, i) => (
					<g key={name} data-section={name}>
						<Line id={`${id}-c${i}`} d={`M200 143 C 270 143, 270 ${binY(i)}, 336 ${binY(i)}`} color={sectionColor(i)} />
						<Flow
							path={`${id}-c${i}`}
							dots={dotsFor(counts[i] ?? 0, max)}
							dur={dur}
							offset={i * 0.21}
							color={sectionColor(i)}
						/>
						<Bin x={340} y={binY(i)} name={name} count={counts[i] ?? 0} max={max} color={sectionColor(i)} />
					</g>
				))}
				{top.map((event, j) => {
					const section = sectionOf(event.category);
					const from = binY(section);
					const color = sectionColor(section);
					return (
						<g key={event.id}>
							<Line
								id={`${id}-n${j}`}
								d={`M500 ${from} C 550 ${from}, 550 ${eventY(j)}, 596 ${eventY(j)}`}
								color={color}
							/>
							<Flow path={`${id}-n${j}`} dots={2} dur={dur} offset={j * 0.33} color={color} />
							<EventRow x={606} y={eventY(j)} event={event} color={color} />
						</g>
					);
				})}
			</svg>
			<svg
				viewBox="0 0 360 250"
				className="np-live hidden h-auto w-full mobile:block"
				role="img"
				aria-label={COPY.vizPipeline}
			>
				<StageHead x={16} n={1} label={COPY.stages.collect} />
				<Arrow x={150} />
				<StageHead x={196} n={2} label={COPY.stages.classify} />
				<Source x={8} y={111} width={120} total={total} />
				{SECTIONS.map((name, i) => (
					<g key={name} data-section={name}>
						<Line id={`${id}-m${i}`} d={`M128 143 C 160 143, 160 ${binY(i)}, 188 ${binY(i)}`} color={sectionColor(i)} />
						<Flow
							path={`${id}-m${i}`}
							dots={dotsFor(counts[i] ?? 0, max)}
							dur={dur}
							offset={i * 0.21}
							color={sectionColor(i)}
						/>
						<Bin x={192} y={binY(i)} name={name} count={counts[i] ?? 0} max={max} color={sectionColor(i)} />
					</g>
				))}
			</svg>
			<div className="np-live hidden flex-col gap-2 mobile:flex">
				<span className="flex items-center gap-2 font-bold">
					<span className="flex size-[18px] items-center justify-center rounded-full bg-primary text-[11px] text-[#ffffff]">
						3
					</span>
					{COPY.stages.news}
				</span>
				<ul className="m-0 flex list-none flex-col gap-2 p-0">
					{top.map((event) => (
						<li key={event.id} className="flex min-w-0 items-center gap-2 text-small" data-event={event.id}>
							<span
								className="size-2 shrink-0 rounded-full"
								style={{ background: sectionColor(sectionOf(event.category)) }}
								aria-hidden
							/>
							<a
								href={event.articles[0].link}
								target="_blank"
								rel="noopener noreferrer"
								className="truncate font-semi-bold text-text no-underline hover:underline"
							>
								{event.articles[0].title}
							</a>
							<span className="shrink-0 text-sub-text">{COPY.outlets(event.outlets)}</span>
						</li>
					))}
				</ul>
			</div>
		</>
	);
}
