import Link from 'next/link';
import type { BreakingArchiveItem } from '@newpick/shared';
import { BREAKING } from '@/copy';
import { ROUTES } from '@/constants/routes';
import { cx } from '@/styles/tw';
import type { BreakingDay, BreakingThread } from '../threads';
import { kstDateTime, kstDayKey, kstTime } from '../time';

const COPY = BREAKING.archive;

/**
 * 지난 속보: 날짜마다 제목(굵은 실선 아래 '12월 3일 수요일' · 속보 n건)을 두고, 그 아래 사건마다 카드 하나.
 * 카드 맨 위는 그 사건의 가장 새 속보(시각 · 제목 · 이유), 같은 사건의 앞선 속보는 카드 아래에 세로 실선으로 잇는다
 */
export default function BreakingDays({ days }: { days: BreakingDay[] }) {
	return (
		<div className="flex flex-col gap-14 mobile:gap-10">
			{days.map((day) => (
				<section key={day.key} aria-labelledby={`breaking-day-${day.key}`} className="flex flex-col gap-5">
					<div className="flex items-baseline justify-between gap-3 border-0 border-b-2 border-solid border-text pb-3">
						<h2 id={`breaking-day-${day.key}`} className="m-0 text-large font-bold">
							{day.label}
						</h2>
						<span className="text-small text-sub-text">{COPY.dayCount(day.count)}</span>
					</div>
					<ol className="m-0 flex list-none flex-col gap-4 p-0">
						{day.threads.map((thread) => (
							<li key={thread.key}>
								<ThreadCard thread={thread} day={day.key} />
							</li>
						))}
					</ol>
				</section>
			))}
		</div>
	);
}

/** 사건 카드: 가장 새 속보를 크게, 앞선 속보는 아래에 (그날이 아니면 날짜도) */
function ThreadCard({ thread, day }: { thread: BreakingThread; day: string }) {
	const [latest, ...earlier] = thread.alerts;
	return (
		<article
			className={cx(
				'flex flex-col gap-4 rounded-surface border border-solid bg-background p-6 mobile:p-5',
				// 이어진 사건은 왼쪽에 굵은 색 띠: 한 사건이 여러 번 나왔다는 것을 훑어보며 알게
				earlier.length ? 'border-border border-l-4 border-l-primary' : 'border-border',
			)}
		>
			<div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-small text-sub-text">
				<time dateTime={latest.detectedAt} className="tabular-nums">
					{kstTime(latest.detectedAt)}
				</time>
				{earlier.length > 0 && (
					<span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[0.75rem] font-semi-bold text-primary">
						{COPY.thread(thread.alerts.length)}
					</span>
				)}
			</div>
			<Link href={ROUTES.breaking(latest.id)} className="group flex flex-col gap-2 text-inherit no-underline">
				<strong className="text-large leading-snug font-bold break-keep group-hover:underline">
					{latest.headline}
				</strong>
				{latest.reason && <span className="line-clamp-2 break-keep text-sub-text">{latest.reason}</span>}
			</Link>
			{earlier.length > 0 && (
				<div className="flex flex-col gap-2 border-0 border-t border-solid border-border pt-4">
					<h3 className="m-0 text-[0.75rem] font-semi-bold text-sub-text">{COPY.earlier}</h3>
					<Timeline alerts={earlier} day={day} />
				</div>
			)}
		</article>
	);
}

/**
 * 같은 사건의 속보를 세로 실선으로 잇는다 (새것부터). day와 같은 날이면 시각만, 아니면 날짜와 시각.
 * current가 있으면 그 속보는 링크 없이 굵게 (속보 하나 화면)
 */
export function Timeline({ alerts, day, current }: { alerts: BreakingArchiveItem[]; day?: string; current?: number }) {
	return (
		<ol className="m-0 flex list-none flex-col p-0">
			{alerts.map((alert) => {
				const here = alert.id === current;
				const when =
					day && kstDayKey(alert.detectedAt) === day ? kstTime(alert.detectedAt) : kstDateTime(alert.detectedAt);
				const body = (
					<>
						<time dateTime={alert.detectedAt} className="text-[0.75rem] text-sub-text tabular-nums">
							{when}
							{here && <span className="font-semi-bold text-primary"> · {COPY.current}</span>}
						</time>
						<span className={cx('text-small leading-snug break-keep', here ? 'font-bold' : 'font-semi-bold')}>
							{alert.headline}
						</span>
					</>
				);
				return (
					<li
						key={alert.id}
						className={cx(
							'relative pb-4 pl-6 last:pb-0',
							// 점 사이를 잇는 실선 (마지막 속보는 점까지)
							'before:absolute before:top-[0.45rem] before:bottom-0 before:left-1.25 before:w-px before:bg-primary/40 last:before:hidden',
						)}
					>
						<span
							aria-hidden
							className={cx(
								'absolute top-[0.3rem] left-0 size-2.75 rounded-full border-2 border-solid border-primary',
								here ? 'bg-primary' : 'bg-background',
							)}
						/>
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
