import { META } from '@/copy';
import { ROUTES } from '@/constants/routes';
import { ArticleDetail as IArticleDetail, ArticleSummary as IArticleSummary } from '@/types/article';
import { parseArticles } from '@/utils/parseArticles';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { fetchArticleByCategory, fetchPopularKeywords, fetchSearchNewsletters, fetchTrendList } from '@/api/article';
import { CATEGORIES } from '@/constants/categories';
import { pageMetadata } from '@/constants/site';

import HotSection, { CategoryStats } from '@/app/articles/(main)/_components/HotSection';
import ListSection from '@/app/articles/(main)/_components/ListSection';
import { ITEMS_PER_PAGE } from '@/constants/numbers';
import { NewsletterFilters, filtersKey, readFilters, toApiQuery } from '@/utils/newsletterSearch';
import ArticlesLoading from '@/app/articles/(main)/_components/ArticlesLoading';

const WEEK = 7 * 24 * 60 * 60 * 1000;

/** 분야 페이지 배너의 요약: 최근 7일 편 수 */
function summarize(newsletters: IArticleDetail[]): CategoryStats {
	const since = Date.now() - WEEK;
	return { weekCount: newsletters.filter((n) => new Date(n.createdAt).getTime() >= since).length };
}

/**
 * 제목과 목록이 ?categoryId=에 따라 달라지므로 요청마다 렌더링합니다.
 * 정적으로 만들면 '전체' 화면이 먼저 보였다가 바뀝니다. (트렌드 조회는 10분간 캐시)
 */
export const dynamic = 'force-dynamic';

/** 관심사를 고르면 제목 · 설명도 그 관심사로 (#15) */
export async function generateMetadata({
	searchParams,
}: {
	searchParams: Promise<{ categoryId?: string }>;
}): Promise<Metadata> {
	const categoryId = Number((await searchParams).categoryId) || 0;
	const category = CATEGORIES.find((c) => c.id === categoryId && c.id !== 0);
	return category
		? pageMetadata(
				`${category.name} 뉴스레터`,
				META.articlesCategory(category.name, category.description),
				ROUTES.articlesByCategory(category.id),
			)
		: pageMetadata('뉴스레터', META.articles, ROUTES.articles);
}

/**
 * 관심사 칩은 같은 페이지의 ?categoryId=만 바꾸므로 loading.tsx가 다시 뜨지 않는다.
 * 관심사마다 key가 다른 Suspense로 감싸, 바꿀 때마다 새 목록을 받는 동안 자리(ArticlesLoading)를 보여 준다 (#17)
 */
type SearchParams = Record<string, string | string[] | undefined>;

/** Next의 searchParams 객체 → URLSearchParams (keyword=a&keyword=b처럼 같은 이름이 여럿이면 배열로 온다) */
const toParams = (raw: SearchParams) => {
	const params = new URLSearchParams();
	Object.entries(raw).forEach(([name, value]) =>
		(Array.isArray(value) ? value : value === undefined ? [] : [value]).forEach((v) => params.append(name, v)),
	);
	return params;
};

export default async function CategoryPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
	const filters = readFilters(toParams(await searchParams));

	return (
		<Suspense key={filters.categoryId} fallback={<ArticlesLoading />}>
			<CategoryContent filters={filters} />
		</Suspense>
	);
}

/**
 * 목록의 첫 묶음을 서버에서 받는다 (#342). 검색 · 태그 · 정렬을 바꿀 때도 key가 바뀌어 새로 받는 동안 목록 자리만 스피너.
 * 못 받으면 initial 없이 그려 브라우저가 받는다 (오류 안내 · 다시 시도는 ListSection)
 */
async function ListData({ filters }: { filters: NewsletterFilters }) {
	try {
		const { items, total } = await fetchSearchNewsletters(toApiQuery(filters, ITEMS_PER_PAGE + 1, 0));
		return <ListSection initial={{ items, total }} />;
	} catch (error) {
		console.error(error);
		return <ListSection />;
	}
}

async function CategoryContent({ filters }: { filters: NewsletterFilters }) {
	const { categoryId } = filters;
	let parsedTrends: IArticleSummary[] = [];
	let stats: CategoryStats | undefined;
	// 오늘(가장 최근 발행일)에 이 분야 뉴스레터가 없을 때 배너에 대신 띄울 이 분야의 가장 최근 것
	let latest: IArticleSummary | undefined;
	/*
	 * 목록 위 '자주 나온 태그' 줄도 서버에서 받는다 (#342). 하이드레이션 뒤 브라우저가 받으면 줄이 늦게 생겨 목록 전체가 46px 밀렸다.
	 * 못 받으면 없이 그려 예전처럼 브라우저가 받는다 (배너는 그대로)
	 */
	const keywordsRequest = fetchPopularKeywords(categoryId || undefined).catch((error) => {
		console.error(error);
		return undefined;
	});
	try {
		const [trends, category] = await Promise.all([
			fetchTrendList(),
			categoryId ? fetchArticleByCategory(categoryId, 30, 0) : Promise.resolve(null),
		]);
		parsedTrends = parseArticles(trends);
		if (category) {
			stats = summarize(category.data ?? []);
			latest = parseArticles((category.data ?? []).slice(0, 1))[0];
		}
	} catch (error) {
		console.error(error);
	}
	const keywords = await keywordsRequest;

	return (
		<div className="np-category-page">
			<HotSection trends={parsedTrends} stats={stats} latest={latest} keywords={keywords} />
			{/* 목록은 배너(TODAY)에 띄운 글도 빼지 않고 다 보여 준다 (건수와 보이는 수가 같게) */}
			<Suspense key={filtersKey(filters)} fallback={<ListSection pending />}>
				<ListData filters={filters} />
			</Suspense>
		</div>
	);
}
