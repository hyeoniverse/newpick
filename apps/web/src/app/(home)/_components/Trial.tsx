import { HOME } from '@/copy';
import { queryKeys } from '@/api/queryKeys';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { CATEGORIES } from '@/constants/categories';
import { fetchEditionPreview } from '@/api/edition';
import { useOpenSubscribe } from '@/hooks/useOpenSubscribe';

import { LuCircleAlert, LuMailOpen } from 'react-icons/lu';
import Button from '@/components/common/Button';
import Title from '@/components/common/Title';
import Text from '@/components/common/Text';
import { SkeletonBlock } from '@/components/common/loader/Skeleton';
import MailView from '@/components/common/MailView';

const INTERESTS = CATEGORIES.slice(1);

/**
 * 체험하기 = 내 뉴스레터 미리보기 (#54, #55).
 * 고른 분야로 엮은 구독 메일을 실제로 보내는 HTML 그대로 보여 준다.
 * 최신 발행본과 그날 편집본만 쓰고 새로 만들지 않는다 (Claude 호출 없음, 비용 0).
 * '이 구성으로 구독하기'는 고른 분야가 미리 선택된 구독 시트를 연다
 */
export default function Trial() {
	const [selected, setSelected] = useState<string[]>(['IT']);
	const openSubscribe = useOpenSubscribe();

	// 고른 순서와 상관없이 같은 조합이면 같은 요청
	const ids = INTERESTS.filter((c) => selected.includes(c.name)).map((c) => c.id);
	const { data, isLoading, isError, refetch } = useQuery({
		queryKey: queryKeys.editionPreview(ids),
		queryFn: () => fetchEditionPreview(ids),
		enabled: ids.length > 0,
		staleTime: 1000 * 60 * 5,
		retry: 1,
	});

	const toggle = (name: string) =>
		setSelected((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]));
	const isAll = selected.length === INTERESTS.length;

	return (
		<div className="np-home-trial-trial">
			<div className="header">
				<Title as="h2" size="small" weight="bold">
					내 뉴스레터 미리보기
				</Title>
				<Text size="small" color="subText">
					{HOME.trial.lead}
				</Text>
				<div className="chips" role="group" aria-label="관심 분야">
					<button
						type="button"
						className={isAll ? 'chip selected' : 'chip'}
						aria-pressed={isAll}
						onClick={() => setSelected(isAll ? [] : INTERESTS.map((c) => c.name))}
					>
						전체
					</button>
					{INTERESTS.map(({ name }) => (
						<button
							key={name}
							type="button"
							className={selected.includes(name) ? 'chip selected' : 'chip'}
							aria-pressed={selected.includes(name)}
							onClick={() => toggle(name)}
						>
							{name}
						</button>
					))}
				</div>
			</div>

			<div className="np-home-trial-mail" aria-live="polite" aria-busy={isLoading}>
				{!ids.length ? (
					<div className="info">
						<span className="badge">
							<LuMailOpen />
						</span>
						<Text size="medium" weight="semiBold">
							{HOME.trial.pickOne}
						</Text>
						<div className="extra" />
					</div>
				) : isLoading ? (
					<MailSkeleton />
				) : isError ? (
					<div className="info">
						<span className="badge error">
							<LuCircleAlert />
						</span>
						<Text size="medium" weight="semiBold">
							{HOME.trial.loadFailed}
						</Text>
						<div className="extra">
							<Button scheme="outline" size="small" onClick={() => refetch()}>
								다시 불러오기
							</Button>
						</div>
					</div>
				) : !data ? (
					<div className="info">
						<span className="badge">
							<LuMailOpen />
						</span>
						<Text size="medium" weight="semiBold">
							{HOME.trial.none}
						</Text>
						<div className="extra">
							<Text size="small" color="subText">
								{HOME.trial.publishTime}
							</Text>
						</div>
					</div>
				) : (
					<MailView subject={data.subject} html={data.html} title="구독 메일 미리보기" />
				)}
			</div>

			<Button
				size="medium"
				scheme="primary"
				className="subscribe"
				disabled={!selected.length}
				onClick={() => openSubscribe(isAll ? CATEGORIES.map((c) => c.name) : selected)}
			>
				{selected.length
					? `이 구성으로 구독하기 (${isAll ? '전체' : `${selected.length}개 분야`})`
					: HOME.trial.pickCategory}
			</Button>
		</div>
	);
}

/**
 * 불러오는 동안 메일 자리: 받은 메일(MailView) 모양 그대로 보낸 사람 · 제목 줄과 본문 칸.
 * 메일 칸 높이 안에 딱 맞고 넘치는 것은 잘라, 창 안이 스크롤되거나 아래 '구독하기' 단추와 겹치지 않게.
 * 예전에는 목록용 카드 스켈레톤(180px × 4장)을 써서 칸보다 길어, 로딩 중에 창 안이 스크롤되고 단추가 그 위에 떴다
 */
function MailSkeleton() {
	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden" aria-hidden data-testid="trial-loading">
			<div className="flex shrink-0 items-center gap-3">
				<SkeletonBlock $width="2.5rem" $height="2.5rem" $radius="50%" className="shrink-0" />
				<div className="flex flex-1 flex-col gap-1.5">
					<SkeletonBlock $width="5rem" $height="0.75rem" className="shrink-0" />
					<SkeletonBlock $width="60%" $height="1.125rem" className="shrink-0" />
				</div>
			</div>
			<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden rounded-[8px] border border-solid border-border p-6">
				<SkeletonBlock $width="40%" $height="1.5rem" className="shrink-0" />
				<SkeletonBlock $height="9rem" $radius="8px" className="shrink-0" />
				{Array.from({ length: 6 }).map((_, i) => (
					<SkeletonBlock key={i} $width={i % 3 === 2 ? '70%' : '100%'} $height="0.875rem" className="shrink-0" />
				))}
			</div>
		</div>
	);
}
