'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { HOME } from '@/copy';
import { cx } from '@/styles/tw';

const COPY = HOME.today;

export type TimelineStep = {
	key: string;
	href: string;
	/** '11월 23일' */
	date: string;
	/** 날짜 축의 마지막 날이면 primary */
	recent: boolean;
	heading: string;
	reason: string;
};

export type TimelineStory = {
	key: string;
	topic: string[];
	category: string;
	/** 'n일째' */
	days: string;
	/** 오래된 것부터. 마지막이 가장 새 소식 */
	steps: TimelineStep[];
};

/** 펼치는 선: 화면 위에서 이만큼 내려온 높이. 이 선이 지나가는 사건을 펼친다 (가운데보다 조금 아래라, 사건이 올라오면 곧 열린다) */
const REVEAL_LINE = 0.6;
/** 펼칠 때 지난 소식이 하나씩 차례로 나타나는 간격 (ms) */
const STAGGER_MS = 70;
/** 위 사건이 접히는 동안 스크롤을 되돌려 주는 시간 (ms): 접는 애니메이션(0.3초)보다 넉넉히 */
const HOLD_MS = 600;

/**
 * 펼칠 사건 하나: 펼치는 선이 지나가는 사건. 선이 아직 목록에 닿지 않았으면 하나도 펼치지 않고(-1), 다 지나갔으면 마지막 사건을 펼친 채로 둔다.
 * 처음(서버에서 그린 화면 포함)에는 모두 접혀 있다
 */
function useRevealIndex(count: number) {
	const refs = useRef<(HTMLElement | null)[]>([]);
	const [active, setActive] = useState(-1);
	useEffect(() => {
		let frame = 0;
		const pick = () => {
			frame = 0;
			const line = window.innerHeight * REVEAL_LINE;
			const rects = refs.current.slice(0, count).map((el) => el?.getBoundingClientRect());
			const index = rects.findIndex((rect) => rect && rect.top <= line && line < rect.bottom);
			// 목록을 다 지나갔으면 마지막 사건은 펼친 채로 (선 위에서 접히면 아래 칸이 끌려 올라간다)
			const passed = (rects.at(-1)?.bottom ?? Infinity) <= line;
			setActive(index >= 0 ? index : passed ? count - 1 : -1);
		};
		const onScroll = () => {
			if (!frame) frame = window.requestAnimationFrame(pick);
		};
		pick();
		window.addEventListener('scroll', onScroll, { passive: true });
		window.addEventListener('resize', onScroll);
		return () => {
			window.removeEventListener('scroll', onScroll);
			window.removeEventListener('resize', onScroll);
			if (frame) window.cancelAnimationFrame(frame);
		};
	}, [count]);
	useHoldPosition(refs, active);
	return { refs, isOpen: (i: number) => i === active };
}

/**
 * 내려가다 아래 사건이 펼쳐지면 위 사건이 접히며 그만큼 화면이 끌려 올라간다. 접히는 동안 매 프레임 위 사건들 높이가 줄어든 만큼
 * 스크롤을 되돌려, 펼쳐지는 사건이 제자리에 있게 한다 (사용자가 스크롤한 만큼은 건드리지 않는다: 높이 변화만 되돌린다).
 * 브라우저의 스크롤 고정(overflow-anchor)이 겹쳐 두 번 되돌리지 않게 그동안은 끈다. 올라갈 때는 아래 사건이 접혀 위가 그대로라 할 일이 없다
 */
function useHoldPosition(refs: React.RefObject<(HTMLElement | null)[]>, active: number) {
	useEffect(() => {
		if (active <= 0) return;
		const root = document.documentElement;
		const above = () => refs.current.slice(0, active).reduce((sum, el) => sum + (el?.offsetHeight ?? 0), 0);
		let last = above();
		const until = performance.now() + HOLD_MS;
		let frame = 0;
		root.style.overflowAnchor = 'none';
		const tick = () => {
			const now = above();
			if (now !== last) {
				window.scrollBy({ top: now - last, behavior: 'instant' });
				last = now;
			}
			if (performance.now() < until) frame = window.requestAnimationFrame(tick);
			else root.style.overflowAnchor = '';
		};
		frame = window.requestAnimationFrame(tick);
		return () => {
			window.cancelAnimationFrame(frame);
			root.style.overflowAnchor = '';
		};
	}, [refs, active]);
}

/**
 * 휴대폰 이어지는 소식: 사건마다 한 묶음. 위 줄에 소재 태그와 분야 · 며칠째, 그 아래 소식들을 오래된 것부터 세로 실선으로 잇는다.
 * 처음에는 모두 가장 새 소식만 남기고 접혀 있고(날짜 옆에 '지난 소식 n개'), 스크롤해 펼치는 선(화면 60% 높이)이 지나가는 사건 하나만 지난 소식까지 펼친다.
 * 다른 사건이 펼쳐지면 앞 사건은 접힌다 (목록을 다 지나간 뒤에는 마지막 사건을 펼친 채로).
 * 위 사건이 접히는 만큼은 스크롤을 되돌려 화면이 튀지 않게 한다 (useHoldPosition).
 * 펼칠 때는 0.45초 동안 빠르게 열리다 부드럽게 멈추고 지난 소식이 위에서부터 차례로 나타나며, 접을 때는 0.3초로 짧게.
 * 가장 새 소식은 채운 점 · 굵은 제목 · 새로 나온 것. 움직임 줄이기면 애니메이션 없이 바로 바뀐다
 */
export default function ContinuingTimeline({ stories }: { stories: TimelineStory[] }) {
	const { refs, isOpen } = useRevealIndex(stories.length);
	return (
		<ul className="m-0 hidden list-none flex-col p-0 mobile:flex" aria-label={COPY.continuing}>
			{stories.map((story, s) => {
				const open = isOpen(s);
				const earlier = story.steps.length - 1;
				return (
					<li
						key={story.key}
						ref={(el) => {
							refs.current[s] = el;
						}}
						className="flex flex-col gap-3 border-0 border-b border-solid border-light-grey py-5 first:pt-0"
						data-continuing
						data-open={open}
					>
						<div className="flex items-baseline justify-between gap-3">
							<span className="flex flex-wrap gap-x-1.5 text-medium font-bold break-keep" data-topic>
								{story.topic.map((tag) => (
									<span key={tag}>#{tag}</span>
								))}
							</span>
							<span className="shrink-0 text-[0.75rem] text-sub-text">
								<span className="font-semi-bold text-primary">{story.category}</span>
								{' · '}
								{story.days}
							</span>
						</div>
						<ol className="m-0 flex list-none flex-col p-0">
							{story.steps.map((step, i) => {
								const isLatest = i === earlier;
								return (
									<li
										key={step.key}
										className={cx(
											'group grid transition-[grid-template-rows,opacity] motion-reduce:transition-none',
											// 펼칠 때: 빠르게 열리다 부드럽게 멈춤 · 접을 때: 짧게
											open
												? 'duration-450 ease-[cubic-bezier(0.22,1,0.36,1)]'
												: 'duration-300 ease-[cubic-bezier(0.4,0,1,1)]',
											isLatest || open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
										)}
										// 펼칠 때만 위 소식부터 차례로 (접을 때는 한꺼번에)
										style={{ transitionDelay: open && !isLatest ? `${i * STAGGER_MS}ms` : '0ms' }}
										aria-hidden={!isLatest && !open ? true : undefined}
									>
										{/* 점 · 실선은 안쪽에: 접히면 함께 숨는다 (아래 여백은 링크에 둔다. 이 상자에 두면 접혀도 여백만큼 남는다). 실선은 첫 소식은 점에서, 마지막 소식은 점까지 (펼쳤을 때만) */}
										<div
											className={cx(
												'relative min-h-0 overflow-hidden pl-6',
												'before:absolute before:top-0 before:bottom-0 before:left-1.25 before:w-px before:bg-primary/40',
												'group-first:before:top-[0.4rem] group-last:before:bottom-auto group-last:before:h-[0.4rem] group-only:before:hidden',
												isLatest && !open && 'before:hidden',
											)}
										>
											<span
												aria-hidden
												className={cx(
													'absolute top-[0.4rem] left-0 size-2.75 rounded-full border-2 border-solid border-primary',
													isLatest ? 'bg-primary' : 'bg-background',
												)}
											/>
											<Link
												href={step.href}
												tabIndex={!isLatest && !open ? -1 : undefined}
												className={cx(
													'flex flex-col gap-1 text-inherit no-underline active:opacity-70',
													!isLatest && 'pb-4',
												)}
											>
												<span className="flex items-center gap-1.5 text-[0.75rem]">
													<span className={step.recent ? 'font-semi-bold text-primary' : 'text-sub-text'}>
														{step.date}
													</span>
													{/* 접혀 있을 때만: 위에 지난 소식이 몇 개 더 있는지 */}
													{isLatest && earlier > 0 && (
														<span
															className={cx(
																'text-sub-text transition-opacity duration-300 motion-reduce:transition-none',
																open && 'opacity-0',
															)}
															aria-hidden={open || undefined}
														>
															· {COPY.continuingEarlier(earlier)}
														</span>
													)}
												</span>
												<span
													className={cx(
														'text-small leading-snug break-keep',
														isLatest ? 'font-bold' : 'font-semi-bold text-sub-text',
													)}
												>
													{step.heading}
												</span>
												{isLatest && step.reason && (
													<span className="line-clamp-2 text-[0.75rem] leading-relaxed text-sub-text">
														{step.reason}
													</span>
												)}
											</Link>
										</div>
									</li>
								);
							})}
						</ol>
					</li>
				);
			})}
		</ul>
	);
}
