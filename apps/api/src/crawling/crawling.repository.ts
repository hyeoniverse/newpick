import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CrawledNews } from './schema/crawling.schema';
import { CategoryRepository } from 'src/category/category.repository';
import { kstDayRange, kstStamp } from 'src/common/kst';
import { AppException } from 'src/common/errors/app.exception';
import { errorMessage } from 'src/common/error-message';

const HOUR_MS = 60 * 60 * 1000;

@Injectable()
export class CrawlingRepository {
	constructor(
		@InjectModel(CrawledNews.name)
		private readonly crawledNews: Model<CrawledNews>,
		private readonly categoryRepository: CategoryRepository,
	) {}

	private readonly logger = new Logger(CrawlingRepository.name);

	async getAllNews(): Promise<CrawledNews[]> {
		return await this.crawledNews.find().exec();
	}
	// 크롤링 데이터 저장
	async createCrawledNews(dataArray: CrawledNews[]): Promise<CrawledNews[]> {
		const news: CrawledNews[] = [];
		try {
			for (const data of dataArray) {
				await this.crawledNews.findOneAndUpdate(
					{ link: data.link },
					{ $setOnInsert: data },
					{ upsert: true, new: false },
				);
				news.push(data);
			}
			return news;
		} catch (error) {
			this.logger.error(`Failed to create data: ${errorMessage(error)}`);
			throw error;
		}
	}
	/** 이미 모은 링크 (하루 여러 번 수집하므로, 상세 페이지를 열기 전에 겹친 기사를 건너뛴다) */
	async findExistingLinks(links: string[]): Promise<Set<string>> {
		if (!links.length) return new Set();
		const rows = await this.crawledNews.find({ link: { $in: links } }, { link: 1 }).lean();
		return new Set(rows.map((row) => row.link));
	}

	/**
	 * 요약할 기사: [start, end] 사이에 처음 모은 이 분야 기사 (AI 요약은 '그날의 뉴스'만, 최신부터)
	 */
	/**
	 * 뉴스레터 재료: 그 사이에 처음 모았고, 기사도 그 사이에 나온 것만.
	 * 네이버 헤드라인에는 하루 넘게 지난 기사도 남아 있어, 모은 시각만 보면 며칠 전 기사가 섞인다
	 */
	async getCrawledNewsBetween(start: Date, end: Date, categoryId: number) {
		const category = await this.categoryRepository.findById(categoryId);
		if (!category) throw new AppException('CATEGORY_NOT_FOUND');
		return this.crawledNews
			.find({
				createdAt: { $gte: start, $lte: end },
				publishedAt: { $gte: kstStamp(start) },
				category: category.name,
			})
			.sort({ createdAt: -1 })
			.lean<CrawledNews[]>()
			.exec();
	}

	/** 뉴스레터를 쓰며 계산한 임베딩을 남긴다 (추천 기사에서 다시 쓴다) */
	async saveEmbeddings(items: { link: string; embedding: number[] }[]) {
		if (!items.length) return;
		await this.crawledNews.bulkWrite(
			items.map(({ link, embedding }) => ({
				updateOne: { filter: { link }, update: { $set: { embedding } } },
			})),
			{ ordered: false },
		);
	}

	/** 추천 후보: 뉴스레터 재료와 같은 조건 — 그 사이에 모았고 기사도 그 사이에 나온 것 (본문 · 임베딩 포함) */
	async findForRecommend(start: Date, end: Date) {
		return this.crawledNews
			.find(
				{
					createdAt: { $gte: start, $lte: end },
					publishedAt: { $gte: kstStamp(start) },
				},
				{
					title: 1,
					link: 1,
					source: 1,
					category: 1,
					content: 1,
					publishedAt: 1,
					embedding: 1,
				},
			)
			.lean<Pick<CrawledNews, 'title' | 'link' | 'source' | 'category' | 'content' | 'publishedAt' | 'embedding'>[]>()
			.exec();
	}

	/**
	 * 속보가 이미 알려진 일인지 볼 때: 보도 시각이 [start, end)인 기사 제목 (최근 것부터 limit건).
	 * 모은 시각으로도 한 번 더 걸러 오래된 기사를 다 읽지 않는다
	 */
	async findTitlesPublishedBetween(start: Date, end: Date, limit: number) {
		return this.crawledNews
			.find(
				{ createdAt: { $gte: start }, publishedAt: { $gte: kstStamp(start), $lt: kstStamp(end) } },
				{ title: 1, _id: 0 },
			)
			.sort({ createdAt: -1 })
			.limit(limit)
			.lean<Pick<CrawledNews, 'title'>[]>()
			.exec();
	}

	/**
	 * 홈 실시간 사건: since 뒤에 모은 기사 (새것부터). 제목 · 링크 · 언론사 · 분야 · 시각과, 사건 묶기 임베딩에 쓸 본문 앞부분만
	 * (본문 전체 · 사진은 무거워 빼고, 본문은 내보내지도 않는다)
	 */
	async findRecentForFeed(limit: number, since?: Date) {
		return this.crawledNews
			.aggregate<{
				title: string;
				link: string;
				source?: string;
				category?: string[];
				publishedAt?: string;
				createdAt: Date;
				lead?: string;
			}>([
				{ $match: since ? { createdAt: { $gte: since } } : {} },
				{ $sort: { createdAt: -1 } },
				{ $limit: limit },
				{
					$project: {
						_id: 0,
						title: 1,
						link: 1,
						source: 1,
						category: 1,
						publishedAt: 1,
						createdAt: 1,
						lead: { $substrCP: [{ $ifNull: ['$content', ''] }, 0, 300] },
					},
				},
			])
			.exec();
	}

	// 가장 최근 크롤링 데이터 조회
	async getLatestCrawledNews(): Promise<CrawledNews | null> {
		return await this.crawledNews.findOne().sort({ createdAt: -1 });
	}
	/**
	 * 관리자 목록 (#31): 기간 안 수집 기사를 최신순으로, 관심사 · 언론사 · 제목으로 거르고 쪽 단위로.
	 * 본문은 무거워 빼고, 사진은 첫 장만
	 */
	async listForAdmin(q: {
		start: Date;
		end: Date;
		category?: string;
		source?: string;
		title?: string;
		limit: number;
		offset: number;
		/** 제목 가나다순 (없으면 최신 수집부터) */
		sortByTitle?: 'asc' | 'desc';
	}) {
		const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		const period = { createdAt: { $gte: q.start, $lte: q.end } };
		// 언론사 고르기 칸: 거르기와 상관없이 이 기간에 수집된 언론사 전부
		const sources = ((await this.crawledNews.distinct('source', period)) as string[])
			.filter(Boolean)
			.sort((a, b) => a.localeCompare(b, 'ko'));
		// 목록에서 고른 이름이면 그 언론사만 ('연합뉴스'가 '연합뉴스TV'까지 잡지 않게), 아니면 이름 일부로
		const sourceFilter =
			q.source && (sources.includes(q.source) ? q.source : { $regex: escape(q.source), $options: 'i' });
		const filter: Record<string, unknown> = {
			...period,
			...(q.category && { category: q.category }),
			...(sourceFilter && { source: sourceFilter }),
			...(q.title && { title: { $regex: escape(q.title), $options: 'i' } }),
		};
		const [items, total] = await Promise.all([
			this.crawledNews
				.find(filter, {
					title: 1,
					link: 1,
					source: 1,
					category: 1,
					publishedAt: 1,
					createdAt: 1,
					images: { $slice: 1 },
				})
				.sort(q.sortByTitle ? { title: q.sortByTitle === 'asc' ? 1 : -1, _id: -1 } : { createdAt: -1, _id: -1 })
				// 한국어 가나다순
				.collation({ locale: 'ko' })
				.skip(q.offset)
				.limit(q.limit)
				.lean(),
			this.crawledNews.countDocuments(filter),
		]);
		return { items, total, sources };
	}

	/** 이 관심사로 since 이후 모은 기사 수 (관리자 관심사 현황 #31) */
	async countByCategorySince(category: string, since: Date): Promise<number> {
		return this.crawledNews.countDocuments({
			category,
			createdAt: { $gte: since },
		});
	}

	/** 기간 [start, end] 동안 수집한 기사 수 (#21 관리자 대시보드) */
	/** since부터 모은(createdAt) 기사 수를 한 시간 칸 · 분야(마지막 분야)마다 */
	async countByHour(since: Date): Promise<{ _id: { hour: number; category: string | null }; count: number }[]> {
		const ms = { $toLong: '$createdAt' };
		return this.crawledNews.aggregate<{ _id: { hour: number; category: string | null }; count: number }>([
			{ $match: { createdAt: { $gte: since } } },
			{
				$group: {
					_id: { hour: { $subtract: [ms, { $mod: [ms, HOUR_MS] }] }, category: { $arrayElemAt: ['$category', -1] } },
					count: { $sum: 1 },
				},
			},
		]);
	}

	async countBetween(start: Date, end: Date): Promise<number> {
		return this.crawledNews.countDocuments({
			createdAt: { $gte: start, $lte: end },
		});
	}
	// 가장 오래된 데이터 조회
	async getOldestCrawledNews(): Promise<CrawledNews | null> {
		return await this.crawledNews.findOne().sort({ createdAt: 1 });
	}
	// 크롤링 데이터 조회
	async getCrawledNews(
		dateStart: string,
		dateEnd: string,
		categoryId: number,
	): Promise<{ news: CrawledNews[]; dateStart: string; dateEnd: string }> {
		// KST 기준 하루 단위. (이전 .utc(true)는 범위를 9시간 늦게 밀어 당일 08:00 크롤링 결과가 빠졌음)
		const { start: startDate, end: endDate } = kstDayRange(dateStart, dateEnd);
		const categoryName = await this.categoryRepository.findById(categoryId);
		if (!categoryName) throw new AppException('CATEGORY_NOT_FOUND');
		// 디버깅을 위한 로그 추가
		this.logger.debug('DB 검색 범위:', {
			startDate,
			endDate,
			categoryName,
		});
		try {
			const news = await this.crawledNews
				.find({
					createdAt: {
						$gte: startDate,
						$lte: endDate,
					},
					category: categoryName.name,
				})
				.sort({ createdAt: -1 })
				.lean<CrawledNews[]>()
				.exec();
			return {
				news,
				dateStart,
				dateEnd,
			};
		} catch (error) {
			this.logger.error(`Failed to fetch data: ${errorMessage(error)}`);
			throw error;
		}
	}
	// 고유 링크로 해당 크롤링 데이터 조회
	async getCrawledNewsByLink(link: string): Promise<CrawledNews> {
		try {
			const news = await this.crawledNews
				.findOne({
					link: link,
				})
				.exec();

			if (!news) {
				throw new AppException('NOT_FOUND');
			}

			return news;
		} catch (error) {
			this.logger.error(`Failed to fetch data: ${errorMessage(error)}`);
			throw error;
		}
	}
	// 카테고리별 크롤링 데이터 조회
	async getCrawledNewsByCategory(category: string): Promise<CrawledNews[]> {
		return await this.crawledNews.find({ category: category }).exec();
	}
	// 카테고리별 크롤링 데이터 수 조회
	async getNewsCountPerCategory() {
		const news = await this.getAllNews();
		const categories = await this.categoryRepository.findAll();
		this.logger.debug(`분야별 기사 수 세기: 기사 ${news.length}건 · 분야 ${categories.length}개`);

		const newsCountPerCategory: Record<number, number> = {};
		categories.map(async (category) => {
			newsCountPerCategory[category.id] = news.filter((item) => item.category.includes(category.name)).length;
		});
		return newsCountPerCategory;
	}
}
