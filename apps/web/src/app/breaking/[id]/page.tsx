import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BREAKING } from '@/copy';
import { ROUTES } from '@/constants/routes';
import { DEFAULT_OG_IMAGE } from '@/constants/site';
import { fetchBreakingArchive, fetchBreakingItem } from '@/api/edition';
import { Articles, Label } from '@/components/common/Breaking';
import Image from '@/components/common/Image';
import { cx } from '@/styles/tw';
import { Timeline } from '../_components/BreakingThreads';
import { kstDateTime } from '../time';

const COPY = BREAKING.archive;
type Params = { params: Promise<{ id: string }> };

export const revalidate = 60;

/** 숫자가 아니면 부르지 않는다. 없거나 아직 나가지 않았으면 null */
const load = (id: string) => (/^\d+$/.test(id) ? fetchBreakingItem(id) : Promise.resolve(null));

export async function generateMetadata({ params }: Params): Promise<Metadata> {
	const item = await load((await params).id).catch(() => undefined);
	if (item === null) return { title: '찾을 수 없는 속보', robots: { index: false } };
	if (!item) return {};
	const title = `[속보] ${item.headline}`;
	const images = item.image ? [{ url: item.image, alt: item.headline }] : [DEFAULT_OG_IMAGE];
	return {
		title,
		description: item.reason,
		alternates: { canonical: ROUTES.breaking(item.id) },
		openGraph: { type: 'article', url: ROUTES.breaking(item.id), title, description: item.reason, images },
	};
}

/** 속보 하나 (메일의 '뉴픽에서 보기'): 사진 · 속보 · 시각 · 사건 · 이유 · 같은 사건의 흐름 · 관련 기사 */
export default async function BreakingPage({ params }: Params) {
	const [item, archive] = await Promise.all([
		load((await params).id),
		// 같은 사건의 다른 속보 (지난 속보 목록과 같은 응답, 1분 캐시). 못 읽으면 흐름만 빼고 보인다
		fetchBreakingArchive().catch(() => []),
	]);
	if (!item) notFound();
	const flow = archive.filter((alert) => alert.thread === item.thread);
	return (
		<article className="flex w-full flex-col gap-8 py-12 mobile:py-8">
			<div className="flex flex-col gap-4">
				<div className="flex items-center gap-3">
					<Label />
					<time dateTime={item.detectedAt} className="text-small text-sub-text">
						{kstDateTime(item.detectedAt)}
					</time>
				</div>
				<h1 className="m-0 text-[2.5rem] leading-tight font-bold break-keep mobile:text-[1.625rem]">{item.headline}</h1>
				{item.reason && <p className="m-0 text-large leading-relaxed break-keep text-sub-text">{item.reason}</p>}
			</div>
			{/* PC: 왼쪽에 관련 기사, 오른쪽에 사진 (사진이 없으면 기사만 넓게). 휴대폰은 사진이 먼저 */}
			<div
				className={cx(
					'grid gap-10 mobile:grid-cols-1 mobile:gap-6',
					item.image && 'grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]',
				)}
			>
				{item.image && (
					<Image
						src={item.image}
						alt=""
						ratio="wide"
						sizes="(max-width: 767px) 100vw, 55vw"
						className="order-2 w-full rounded-surface mobile:order-1"
						priority
					/>
				)}
				<div className="order-1 flex flex-col gap-6 mobile:order-2">
					{flow.length > 1 && (
						<section className="flex flex-col gap-3">
							<h2 className="m-0 text-medium font-bold">{COPY.flow}</h2>
							<Timeline alerts={flow} current={item.id} />
						</section>
					)}
					<section className="flex flex-col gap-2">
						<h2 className="m-0 text-medium font-bold">{COPY.articles}</h2>
						<Articles notice={item} />
					</section>
					<Link href={ROUTES.breakingArchive} className="w-fit font-semi-bold text-primary">
						← {COPY.back}
					</Link>
				</div>
			</div>
		</article>
	);
}
