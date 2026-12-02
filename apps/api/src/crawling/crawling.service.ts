import { Injectable, Logger } from '@nestjs/common';
import type { PipelineStep } from '@newpick/shared';
import { CrawlerService } from './crawler.service';
import { CrawlingRepository } from './crawling.repository';
import { CrawledNews } from './schema/crawling.schema';
import { FindCategoryService } from 'src/category/find-category.service';
import { errorMessage } from 'src/common/error-message';

/**
 * 분야 첫 화면에서 한 번에 가져오는 '최신 기사' 목록 수 (시간순, 헤드라인 아래).
 * 헤드라인(네이버 편집, 5건 안팎)은 새벽 · 주말에 몇 시간씩 그대로라 매시간 모아도 새 기사가 거의 없었다.
 * 최신 기사 목록은 보도 순으로 계속 바뀌어 새벽 속보도 들어온다. 이미 모은 기사는 건너뛰므로 실제로 받는 건 새로 올라온 것만
 */
export const LATEST_LIMIT = 20;

/** 분야 첫 화면의 기사 링크: 헤드라인 먼저, 그 뒤 최신 기사 LATEST_LIMIT건. 같은 기사는 한 번만 */
export function sectionLinks(document: Document) {
	const read = (selector: string) =>
		Array.from(document.querySelectorAll<HTMLAnchorElement>(selector))
			.map((news) => ({
				title: news.textContent?.trim() ?? '',
				link: news.href || null,
			}))
			.filter((news): news is { title: string; link: string } => !!news.link);
	const headlines = read('.sa_item._SECTION_HEADLINE .sa_text_title');
	const latest = read('.sa_item._LAZY_LOADING_WRAP .sa_text_title').slice(0, LATEST_LIMIT);
	const seen = new Set<string>();
	return [...headlines, ...latest].filter((news) => {
		if (seen.has(news.link)) return false;
		seen.add(news.link);
		return true;
	});
}

/**
 * 수집 진행을 알릴 곳 (홈 실시간 뉴스). SchedulerService가 PipelineLiveService에 이어 준다:
 * 수집 모듈이 pipeline 모듈을 물면 서로 import하게 된다 (pipeline은 수집한 기사를 읽는다)
 */
export type CrawlProgress = {
	step(key: 'fetch' | 'classify', patch: Partial<Omit<PipelineStep, 'key' | 'label'>>): void;
	/** 분야(네이버 섹션 번호 '100' 등) 하나를 읽어 들어온 기사 */
	arrive(items: CrawledNews[], section: string): void;
};

@Injectable()
export class CrawlingService {
	constructor(
		private readonly crawlerService: CrawlerService,
		private readonly crawlingRepository: CrawlingRepository,
		private readonly findCategoryService: FindCategoryService,
	) {}

	/** 홈 실시간 뉴스에 진행을 알릴 곳 (수집이 돌 때만 반영된다) */
	private progress?: CrawlProgress;
	setProgress(progress: CrawlProgress) {
		this.progress = progress;
	}

	private readonly logger = new Logger(CrawlingService.name);

	private readonly links = [
		'https://news.naver.com/section/100',
		'https://news.naver.com/section/101',
		'https://news.naver.com/section/102',
		'https://news.naver.com/section/103',
		'https://news.naver.com/section/104',
		'https://news.naver.com/section/105',
	];

	async crawling() {
		const crawledData = await this.crawlingNews();
		this.progress?.step('classify', { state: 'running', progress: [0, crawledData.length] });
		let classifiedCount = 0;
		if (crawledData.length) {
			// 카테고리 분류. 고르기에 실패한 기사만 빼고 저장한다
			// (예전엔 한 건만 실패해도 Promise.all이 통째로 실패해 그 회차에 아무것도 저장되지 않았다. 뺀 기사는 다음 회차에 다시 모은다)
			const classified: (CrawledNews | null)[] = await this.crawlerService.setQueue(
				crawledData.map((data: CrawledNews) => async () => {
					const tick = () => this.progress?.step('classify', { progress: [++classifiedCount, crawledData.length] });
					if (data.category.length) {
						tick();
						return data;
					}
					try {
						const setCategory = await this.findCategoryService.findCategory(data.content);
						this.logger.log(setCategory);
						tick();
						if (!setCategory?.categoryName) return null;
						return {
							...data,
							category: [...data.category, setCategory.categoryName],
						} as CrawledNews;
					} catch (error) {
						tick();
						this.logger.warn(`분야 고르기 실패: ${(error as Error).message}`);
						return null;
					}
				}),
			);
			const checkNewsCategory = classified.filter((news): news is CrawledNews => news !== null);
			const skipped = classified.length - checkNewsCategory.length;
			if (skipped) this.logger.warn(`분야를 고르지 못한 기사 ${skipped}건은 저장하지 않음 (다음 수집 때 다시)`);
			const createdData = await this.crawlingRepository.createCrawledNews(checkNewsCategory);
			this.logger.log(`Successfully created ${createdData.length} items`);
			this.progress?.step('classify', { state: 'done', count: createdData.length });
			return createdData;
		}
		// 새 기사가 없었다
		this.progress?.step('classify', { state: 'done', count: 0 });
	}

	async crawlingNews(): Promise<CrawledNews[]> {
		const crawlingResultData: CrawledNews[] = [];
		this.progress?.step('fetch', { state: 'running', count: 0, progress: [0, this.links.length] });
		try {
			for (const [index, link] of this.links.entries()) {
				// 섹션 페이지의 헤드라인 + 최신 기사 목록
				const document = await this.crawlerService.fetchDocument(link);
				const crawlingNews = sectionLinks(document);
				// 하루 여러 번 모으므로 이미 모은 기사는 건너뛴다 (상세 요청 · 분야 분류 호출을 아낀다)
				const existing = await this.crawlingRepository.findExistingLinks(crawlingNews.map((news) => news.link));
				const fresh = crawlingNews.filter((news) => !existing.has(news.link));
				this.logger.log(`${link}: 헤드라인 · 최신 ${crawlingNews.length}건 중 새 기사 ${fresh.length}건`);
				await this.crawlerService.setDelay();
				// 상세 페이지 크롤링
				const crawlingNewsDetail = await this.crawlerService.setQueue(
					fresh.map((news) => async () => this.crawlingNewsDetail(news)),
				);
				// 크롤링 최종 결과 배열에 저장
				const arrived = crawlingNewsDetail.filter((news) => news != null);
				crawlingResultData.push(...arrived);
				// 홈 실시간 뉴스: 분야 하나를 읽을 때마다 바로 보이게 (분야는 섹션으로, 저장 전)
				this.progress?.arrive(arrived, link.split('/').pop() ?? '');
				this.progress?.step('fetch', {
					count: crawlingResultData.length,
					progress: [index + 1, this.links.length],
				});
			}
			this.progress?.step('fetch', { state: 'done' });
			// 크롤링 결과 확인
			this.logger.log(`Successfully crawled ${crawlingResultData.length} items`);
			return crawlingResultData;
		} catch (error) {
			this.logger.error(`Error during crawling: ${errorMessage(error)}`);
			// 하나도 못 모았으면 실패로 올린다 (#341: 원본 사이트를 아예 못 읽어도 '0건 수집 · 성공'으로 남았다)
			if (crawlingResultData.length === 0) throw error;
			// 실패 전까지 모은 결과는 그대로 저장합니다. (undefined를 반환하면 호출부에서 .length 오류)
			return crawlingResultData;
		}
	}

	async crawlingNewsDetail(news: { title: string; link: string }) {
		try {
			const document = await this.crawlerService.fetchDocument(news.link);
			await this.crawlerService.setDelay();

			const meta = (selector: string) => document.querySelector(selector)?.getAttribute('content') || null;
			// 언론사 로고는 스크립트로 그려지므로 메타 태그로 대체합니다.
			const source =
				document.querySelector('.media_end_head_top_logo_img')?.getAttribute('title') ||
				meta('meta[name="twitter:creator"]') ||
				meta('meta[property="og:article:author"]')?.replace(/\s*\|.*$/, '') ||
				null;
			const content = document.querySelector('#dic_area')?.textContent?.trim() || null;
			// 모바일 UA로 받은 페이지에는 날짜 없는 같은 클래스 요소가 먼저 나와서, 날짜 속성이 있는 요소만 고릅니다.
			const publishedAt =
				document.querySelector('.media_end_head_info_datestamp_time[data-date-time]')?.getAttribute('data-date-time') ||
				null;
			const category = Array.from(document.querySelectorAll('.media_end_categorize_item'))
				.map((item) => item.textContent?.trim())
				.filter(Boolean);
			const images = Array.from(document.querySelectorAll('.end_photo_org img'))
				.map((img) => img.getAttribute('data-src') || img.getAttribute('src'))
				.filter(Boolean);

			return {
				regionCode: 'KR',
				title: news.title,
				link: news.link,
				source,
				category,
				publishedAt,
				images,
				content,
			} as CrawledNews;
		} catch (error) {
			this.logger.error(`Error crawling news: ${news.link}`, errorMessage(error));
			return null;
		}
	}
}
