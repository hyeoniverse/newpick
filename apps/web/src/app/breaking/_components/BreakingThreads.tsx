import Link from 'next/link';
import type { BreakingArchiveItem } from '@newpick/shared';
import { BREAKING } from '@/copy';
import { ROUTES } from '@/constants/routes';
import { cx } from '@/styles/tw';
import type { BreakingDay, BreakingThread } from '../threads';
import { kstDateTime, kstDayKey, kstTime } from '../time';

const COPY = BREAKING.archive;

/** 위에 붙는 날짜: 머리글 · 속보 띠 아래 */
const STICKY_TOP = 'top-[calc(var(--header-height,0px)+var(--np-breaking-band,0px)+1.5rem)]';

/**
 * 지난 속보: 신문 지면처럼 날짜마다 한 단. PC는 왼쪽에 날짜(스크롤하는 동안 붙어 있음), 오른쪽에 그날의 사건을 가는 실선으로 나눈다.
 * 휴대폰은 날짜가 위, 사건이 아래. 상자(카드)는 쓰지 않는다: 날짜마다 상자가 겹겹이 쌓여 무거웠다
 */
export default function BreakingDays({ days }: { days: BreakingDay[] }) {
	return (
		<div className="flex flex-col">
			{days.map((day) => {
				const cut = day.label.lastIndexOf(' ');
				return (
					<section
						key={day.key}
						aria-labelledby={`breaking-day-${day.key}`}
						className="grid grid-cols-[10rem_minmax(0,1fr)] gap-x-12 border-0 border-t border-solid border-text py-8 tablet:grid-cols-[8rem_minmax(0,1fr)] tablet:gap-x-8 mobile:grid-cols-1 mobile:gap-y-2 mobile:py-6"
					>
						<div className={cx('flex flex-col gap-1 self-start sticky mobile:static', STICKY_TOP)}>
							<h2
								id={`breaking-day-${day.key}`}
								className="m-0 flex flex-col text-[1.5rem] leading-tight font-bold mobile:flex-row mobile:items-baseline mobile:gap-2 mobile:text-large"
							>
								{day.label.slice(0, cut)}{' '}
								<span className="text-small font-regular text-sub-text">{day.label.slice(cut + 1)}</span>
							</h2>
							<span className="text-small text-sub-text mobile:hidden">{COPY.dayCount(day.count)}</span>
						</div>
						<ol className="m-0 flex list-none flex-col p-0">
							{day.threads.map((thread) => (
								<li
									key={thread.key}
									className="border-0 border-b border-solid border-border py-6 first:pt-0 last:border-b-0 last:pb-0 mobile:first:pt-2"
								>
									<ThreadItem thread={thread} day={day.key} />
								</li>
							))}
						</ol>
					</section>
				);
			})}
		</div>
	);
}

/** 사건 하나: 가장 새 속보(시각 · 제목 · 이유)를 크게, 같은 사건의 앞선 속보는 그 아래에 */
function ThreadItem({ thread, day }: { thread: BreakingThread; day: string }) {
	const [latest, ...earlier] = thread.alerts;
	return (
		<article className="flex flex-col gap-4">
			<Link href={ROUTES.breaking(latest.id)} className="group flex flex-col gap-2 text-inherit no-underline">
				<span className="flex items-center gap-2 text-small text-sub-text">
					<time dateTime={latest.detectedAt} className="tabular-nums">
						{kstTime(latest.detectedAt)}
					</time>
					{earlier.length > 0 && (
						<span className="font-semi-bold text-primary">· {COPY.thread(thread.alerts.length)}</span>
					)}
				</span>
				<strong className="text-[1.375rem] leading-snug font-bold break-keep group-hover:underline mobile:text-large">
					{latest.headline}
				</strong>
				{latest.reason && (
					<span className="line-clamp-2 leading-relaxed break-keep text-sub-text">{latest.reason}</span>
				)}
			</Link>
			{earlier.length > 0 && <Timeline alerts={earlier} day={day} />}
		</article>
	);
}

/**
 * 같은 사건의 속보 (새것부터): 왼쪽 세로 실선 하나에 기대어 시각 · 제목을 한 줄씩. day와 같은 날이면 시각만, 아니면 날짜와 시각.
 * current가 있으면 그 속보는 링크 없이 색으로 표시 (속보 하나 화면)
 */
export function Timeline({ alerts, day, current }: { alerts: BreakingArchiveItem[]; day?: string; current?: number }) {
	return (
		<ol className="m-0 flex list-none flex-col gap-3 border-0 border-l-2 border-solid border-light-grey p-0 pl-4">
			{alerts.map((alert) => {
				const here = alert.id === current;
				const when =
					day && kstDayKey(alert.detectedAt) === day ? kstTime(alert.detectedAt) : kstDateTime(alert.detectedAt);
				const body = (
					<>
						<time dateTime={alert.detectedAt} className="text-[0.8125rem] text-sub-text tabular-nums">
							{when}
							{here && <span className="font-semi-bold text-primary"> · {COPY.current}</span>}
						</time>
						<span className={cx('leading-snug break-keep', here ? 'font-bold text-primary' : 'font-semi-bold')}>
							{alert.headline}
						</span>
					</>
				);
				return (
					<li key={alert.id}>
						{here ? (
							<span className="flex flex-col gap-0.5" aria-current="page">
								{body}
							</span>
						) : (
							<Link
								href={ROUTES.breaking(alert.id)}
								className="group flex flex-col gap-0.5 text-inherit no-underline [&>span]:group-hover:underline"
							>
								{body}
							</Link>
						)}
					</li>
				);
			})}
		</ol>
	);
}
