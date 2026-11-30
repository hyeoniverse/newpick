import type { Metadata } from 'next';
import Link from 'next/link';
import { BREAKING } from '@/copy';
import { ROUTES } from '@/constants/routes';
import { pageMetadata } from '@/constants/site';
import { fetchBreakingArchive } from '@/api/edition';
import { Label } from '@/components/common/Breaking';
import { kstDateTime } from './time';

const COPY = BREAKING.archive;

export const metadata: Metadata = pageMetadata(COPY.title, COPY.meta, ROUTES.breakingArchive);
/** 속보는 하루에 몇 건 되지 않아 1분마다 새로 만들면 충분하다 */
export const revalidate = 60;

/** 지난 속보: 나간 속보를 새것부터. 누르면 속보 하나 (메일의 '뉴픽에서 보기'와 같은 화면) */
export default async function BreakingArchivePage() {
	const items = await fetchBreakingArchive().catch(() => []);
	return (
		<section className="flex w-full flex-col gap-8 py-12 mobile:py-8">
			<div className="flex flex-col gap-2">
				<Label />
				<h1 className="m-0 text-[2rem] font-bold mobile:text-[1.5rem]">{COPY.title}</h1>
				<p className="m-0 text-sub-text">{COPY.lead}</p>
			</div>
			{items.length ? (
				<ol className="m-0 flex list-none flex-col p-0">
					{items.map((item) => (
						<li key={item.id} className="border-b border-solid border-border py-6 first:border-t">
							{/* PC: 왼쪽에 시각, 오른쪽에 사건 · 이유. 휴대폰은 위아래로 */}
							<Link
								href={ROUTES.breaking(item.id)}
								className="group grid grid-cols-[11rem_minmax(0,1fr)] gap-x-8 gap-y-1.5 text-inherit no-underline mobile:grid-cols-1"
							>
								<time dateTime={item.detectedAt} className="pt-1 text-small text-sub-text tabular-nums">
									{kstDateTime(item.detectedAt)}
								</time>
								<span className="flex flex-col gap-1.5">
									<strong className="text-large leading-snug font-bold break-keep group-hover:underline">
										{item.headline}
									</strong>
									{item.reason && <span className="line-clamp-2 break-keep text-sub-text">{item.reason}</span>}
								</span>
							</Link>
						</li>
					))}
				</ol>
			) : (
				<p className="m-0 rounded-surface bg-surface p-8 text-center text-sub-text">{COPY.empty}</p>
			)}
		</section>
	);
}
