import { CrawlerService } from './crawler.service';

/** 네이버 기사 페이지에서 수집이 읽는 자리만 남긴 HTML */
const ARTICLE = `<!doctype html><html><head>
<meta property="og:title" content="반도체 수출 늘어">
<script>window.big = ${JSON.stringify('x'.repeat(1000))}</script>
</head><body>
<img class="media_end_head_top_logo_img" title="연합뉴스">
<span class="media_end_head_info_datestamp_time" data-date-time="2026-12-03 09:10:00">오전 9:10</span>
<em class="media_end_categorize_item">경제</em><em class="media_end_categorize_item">IT</em>
<article id="dic_area"> 반도체 수출이 <b>늘었다</b>. </article>
<span class="end_photo_org"><img data-src="https://img.test/1.jpg" src="https://img.test/blank.gif"></span>
</body></html>`;

describe('기사 페이지 읽기 (#342: jsdom → linkedom)', () => {
	afterEach(() => jest.restoreAllMocks());

	it('받은 HTML을 DOM으로 읽어, 수집이 쓰는 선택자 · 글자 · 속성을 그대로 꺼낼 수 있다 (스크립트는 돌리지 않는다)', async () => {
		jest.spyOn(global, 'fetch').mockResolvedValue(new Response(ARTICLE, { status: 200 }));
		const document = await new CrawlerService().fetchDocument('https://n.news.naver.com/mnews/article/001/1');
		expect(document.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe('반도체 수출 늘어');
		expect(document.querySelector('.media_end_head_top_logo_img')?.getAttribute('title')).toBe('연합뉴스');
		expect(document.querySelector('#dic_area')?.textContent?.trim()).toBe('반도체 수출이 늘었다.');
		expect(
			document.querySelector('.media_end_head_info_datestamp_time[data-date-time]')?.getAttribute('data-date-time'),
		).toBe('2026-12-03 09:10:00');
		expect(Array.from(document.querySelectorAll('.media_end_categorize_item')).map((e) => e.textContent)).toEqual([
			'경제',
			'IT',
		]);
		expect(document.querySelector('.end_photo_org img')?.getAttribute('data-src')).toBe('https://img.test/1.jpg');
		expect((globalThis as { big?: string }).big).toBeUndefined();
	});

	it('응답이 실패면 오류로 알린다', async () => {
		jest.spyOn(global, 'fetch').mockResolvedValue(new Response('', { status: 503 }));
		await expect(new CrawlerService().fetchDocument('https://n.news.naver.com/x')).rejects.toThrow('HTTP 503');
	});
});
