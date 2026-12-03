import type { Metadata } from 'next';
import { BREAKING } from '@/copy';
import { ROUTES } from '@/constants/routes';
import { pageMetadata } from '@/constants/site';
import { fetchBreakingArchive } from '@/api/edition';
import { Label } from '@/components/common/Breaking';
import BreakingDays from './_components/BreakingThreads';
import { groupBreaking } from './threads';

const COPY = BREAKING.archive;

export const metadata: Metadata = pageMetadata(COPY.title, COPY.meta, ROUTES.breakingArchive);
/** 속보는 하루에 몇 건 되지 않아 1분마다 새로 만들면 충분하다 */
export const revalidate = 60;

/** 지난 속보: 날짜별로, 같은 사건은 한 카드에 묶어 새것부터. 누르면 속보 하나 (메일의 '뉴픽에서 보기'와 같은 화면) */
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
				<BreakingDays days={groupBreaking(items)} />
			) : (
				<p className="m-0 rounded-surface bg-surface p-8 text-center text-sub-text">{COPY.empty}</p>
			)}
		</section>
	);
}
