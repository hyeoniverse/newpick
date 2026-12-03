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

/** 읽는 선: 화면 위에서 이만큼 내려온 높이 */
const READING_LINE = 0.5;

/**
 * 펼칠 사건: 읽는 선(화면 가운데)이 지나가는 사건 (선이 목록 위면 첫 사건, 아래면 마지막 사건).
 * 가운데 띠나 '위 끝이 선을 넘은 마지막 것'으로 고르면 접힌 사건이 짧아 둘이 함께 걸려, 가운데 있는 것 대신 아래 것이 열렸다.
 * 펼쳐도 아래로만 늘어나고 위 사건이 접히면 함께 올라가므로, 선이 지나가는 사건은 흔들리지 않는다.
 * 그리기 전(서버 · 테스트)에는 모두 펼친 채로 둔다
 */
function useReadingIndex(count: number) {
	const refs = useRef<(HTMLElement | null)[]>([]);
	const [active, setActive] = useState<number | null>(null);
	useEffect(() => {
		let frame = 0;
		const pick = () => {
			frame = 0;
			const line = window.innerHeight * READING_LINE;
			let index = 0;
			refs.current.slice(0, count).forEach((el, i) => {
				if (el && el.getBoundingClientRect().top <= line) index = i;
			});
			// 위 끝이 선을 넘은 마지막 사건이 곧 선이 지나가는 사건 (사건 사이에 틈이 없다)
			setActive(index);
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
	return { refs, isOpen: (i: number) => active === null || i === active };
}

/**
 * 휴대폰 이어지는 소식: 사건마다 한 묶음. 위 줄에 소재 태그와 분야 · 며칠째, 그 아래 소식들을 오래된 것부터 세로 실선으로 잇는다.
 * 스크롤해서 읽는 선(화면 55% 높이)을 마지막으로 넘은 사건만 지난 소식까지 펼치고(높이가 스르륵 열리며 나타남), 나머지는 가장 새 소식만 남기고 접는다
 * (접혀 있을 때는 날짜 옆에 '지난 소식 n개'). 가장 새 소식은 채운 점 · 굵은 제목 · 새로 나온 것. 움직임 줄이기면 애니메이션 없이 바로 바뀐다
 */
export default function ContinuingTimeline({ stories }: { stories: TimelineStory[] }) {
	const { refs, isOpen } = useReadingIndex(stories.length);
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
											'group grid transition-[grid-template-rows,opacity] duration-500 ease-out motion-reduce:transition-none',
											isLatest || open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
										)}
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
