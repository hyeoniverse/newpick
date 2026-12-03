import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';

/**
 * 저장된 뉴스레터 본문 HTML(newsletter-html.ts가 만든 것)을 다시 구조로 읽는다 (#55).
 * 메일은 사이트 CSS를 쓸 수 없어 인라인 스타일로 다시 그려야 하고, 편집 단계는 글자만 필요하다.
 * 구조를 따로 저장하지 않아도 지난 뉴스레터까지 그대로 쓸 수 있다.
 *
 * 글자는 모두 textContent로 꺼내 다시 이스케이프한다. 강조(<mark>)와 링크(http/https)만 살린다
 */

/** 글자 조각. mark: 형광펜 강조 (#51) */
export type Run = { text: string; mark?: boolean };
export type Link = { text: string; url?: string };

export type Block =
	| { type: 'body'; paragraphs: Run[][] }
	| { type: 'analysis'; label: string; paragraphs: Run[][] }
	| { type: 'stats'; rows: { label: string; value: string; note: string }[] }
	| { type: 'timeline'; rows: { when: string; what: string }[] }
	| { type: 'qa'; rows: { q: string; a: Run[] }[] }
	| { type: 'quote'; text: string; by: string }
	| {
			type: 'debate';
			rows: { side: string; claim: string; source: string }[];
	  };

export type ParsedStory = {
	kicker: string;
	heading: string;
	lead: string;
	image?: { url: string; alt: string; caption: Link[] };
	blocks: Block[];
	sources: Link[];
	/** 관전 포인트 (예전 뉴스레터에는 없다) */
	next?: string;
	/** 소식 태그 (article data-tags, 예전 뉴스레터에는 없다) */
	tags?: string[];
	/** 쓰기 모델이 매긴 중요도 1~5 (article data-importance, #360 이전 뉴스레터에는 없다) */
	importance?: number;
};

export type ParsedNewsletter = {
	briefing: string;
	/** 본문 소식 (아침 속보는 뺀 것). 후속 지켜보기의 소식 번호는 아침 속보를 포함한 화면 순서라 stories 위치와 다르다 */
	stories: ParsedStory[];
	watch: string[];
	/** 오늘 아침 속보: 별도 소식 (없는 날 · 예전 뉴스레터는 빈 배열) */
	morning: ParsedStory[];
};

const isWebUrl = (url?: string | null) => !!url && /^https?:\/\//i.test(url);

const text = (el?: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** 문단 안의 글자와 강조만 */
const runs = (el: Element): Run[] =>
	[...el.childNodes]
		.map((node) => ({
			text: (node.textContent ?? '').replace(/\s+/g, ' '),
			mark: node.nodeName === 'MARK' || undefined,
		}))
		.filter((r) => r.text.trim());

const paragraphs = (el: Element) => [...el.querySelectorAll(':scope > p')].map(runs).filter((p) => p.length);

/** 글자와 링크가 섞인 줄 (사진 설명·출처) */
const links = (el: Element): Link[] =>
	[...el.childNodes]
		.map((node) => {
			const href = node.nodeName === 'A' ? (node as Element).getAttribute('href') : null;
			return {
				text: (node.textContent ?? '').replace(/\s+/g, ' '),
				url: isWebUrl(href) ? href! : undefined,
			};
		})
		.filter((l) => l.text);

function parseBlocks(article: Element): Block[] {
	const blocks: Block[] = [];
	for (const el of article.children) {
		if (el.matches('div.body')) {
			blocks.push({ type: 'body', paragraphs: paragraphs(el) });
		} else if (el.matches('div.analysis')) {
			blocks.push({
				type: 'analysis',
				label: text(el.querySelector('h3')) || '시사점',
				paragraphs: paragraphs(el),
			});
		} else if (el.matches('div.stats')) {
			blocks.push({
				type: 'stats',
				rows: [...el.querySelectorAll('.stat')].map((s) => ({
					label: text(s.querySelector('.label')),
					value: text(s.querySelector('.value')),
					note: text(s.querySelector('.note')),
				})),
			});
		} else if (el.matches('ol.timeline')) {
			blocks.push({
				type: 'timeline',
				rows: [...el.querySelectorAll('li')].map((li) => ({
					when: text(li.querySelector('time')),
					what: text(li.querySelector('span')),
				})),
			});
		} else if (el.matches('dl.qa')) {
			const answers = [...el.querySelectorAll('dd')];
			blocks.push({
				type: 'qa',
				rows: [...el.querySelectorAll('dt')].map((dt, i) => ({
					q: text(dt),
					a: answers[i] ? runs(answers[i]) : [],
				})),
			});
		} else if (el.matches('div.debate')) {
			blocks.push({
				type: 'debate',
				rows: [...el.querySelectorAll('li')].map((li) => ({
					side: text(li.querySelector('.side')),
					claim: text(li.querySelector('.claim')),
					source: text(li.querySelector('.source')),
				})),
			});
		} else if (el.matches('blockquote.quote')) {
			blocks.push({
				type: 'quote',
				text: text(el.querySelector('p')),
				by: text(el.querySelector('cite')),
			});
		}
	}
	return blocks;
}

function parseStory(article: Element): ParsedStory {
	const kicker = article.querySelector('.kicker');
	kicker?.querySelector('.index')?.remove();
	const img = article.querySelector('figure.story-image img');
	const caption = article.querySelector('figure.story-image figcaption');
	const credit = article.querySelector('p.credit');
	const src = img?.getAttribute('src');
	return {
		kicker: text(kicker),
		heading: text(article.querySelector('h2')),
		lead: text(article.querySelector('p.lead')),
		image: isWebUrl(src)
			? {
					url: src!,
					alt: img!.getAttribute('alt') ?? '',
					caption: caption ? links(caption) : [],
				}
			: undefined,
		blocks: parseBlocks(article),
		sources: credit ? sourceLinks(credit) : [],
		...(article.querySelector('p.next span') && {
			next: text(article.querySelector('p.next span')),
		}),
		...(Number(article.getAttribute('data-importance')) > 0 && {
			importance: Number(article.getAttribute('data-importance')),
		}),
		...(article.getAttribute('data-tags') && {
			tags: article
				.getAttribute('data-tags')!
				.split('|')
				.map((t) => t.trim())
				.filter(Boolean),
		}),
	};
}

/** "출처 <a>KBS</a> · 연합뉴스" → 언론사마다 하나. 머리말과 " · "는 그릴 때 다시 붙인다 */
const sourceLinks = (credit: Element): Link[] =>
	links(credit).flatMap((l) =>
		l.url
			? [{ text: l.text.trim(), url: l.url }]
			: l.text
					.replace(/^\s*출처/, '')
					.split('·')
					.map((name) => name.trim())
					.filter(Boolean)
					.map((name) => ({ text: name })),
	);

/** 관전 포인트 모음: 소식마다 있으면 그것, 없으면(예전 구조) 맨 끝 목록 */
const watchOf = (root: Element, stories: ParsedStory[]) => {
	const own = stories.map((s) => s.next).filter((n): n is string => !!n);
	if (own.length) return own;
	return [...root.querySelectorAll('section.watch li')].map((li) => text(li)).filter(Boolean);
};

/**
 * 읽은 결과를 본문 HTML의 해시로 기억해 둔다. JSDOM으로 읽는 데 시간이 걸려, 마이페이지 받은 메일 10통(뉴스레터 약 60편)을
 * 1GB 서버에서 그릴 때 수 초가 걸렸다. 본문이 같으면 결과도 같으므로(다시 만들면 해시가 바뀜) 오래된 결과를 줄 일이 없다
 */
const PARSE_CACHE_MAX = 500;
const parseCache = new Map<string, ParsedNewsletter>();

/** 구조가 없는 예전 뉴스레터(#43 이전)는 소식이 빈 채로 돌려준다. 메일은 제목·요약만 쓴다 */
export function parseNewsletterHtml(html?: string | null): ParsedNewsletter {
	if (!html) return { briefing: '', stories: [], watch: [], morning: [] };
	const key = createHash('sha1').update(html).digest('base64');
	let parsed = parseCache.get(key);
	if (parsed) {
		// 오래 안 쓴 것부터 지우도록 맨 뒤로
		parseCache.delete(key);
	} else {
		parsed = parseHtml(html);
		if (parseCache.size >= PARSE_CACHE_MAX) parseCache.delete(parseCache.keys().next().value!);
	}
	parseCache.set(key, parsed);
	// 부르는 쪽이 고쳐도 기억해 둔 결과는 그대로이게 복사본을
	return structuredClone(parsed);
}

function parseHtml(html: string): ParsedNewsletter {
	const empty = { briefing: '', stories: [], watch: [], morning: [] };
	const root = (parseHTML(html).document as unknown as Document).querySelector('.newsletter');
	if (!root) return empty;
	// linkedom은 문자 참조(&amp; · &#39;)마다 글자 노드를 나눈다. 이웃한 글자 노드를 합쳐 jsdom과 같은 조각으로 읽는다
	root.normalize();
	const all = [...root.querySelectorAll('article.story')]
		.map((el) => ({
			story: parseStory(el),
			morning: !!el.closest('section.morning'),
		}))
		.filter(({ story }) => story.heading);
	const stories = all.filter((s) => !s.morning).map((s) => s.story);
	const morning = all.filter((s) => s.morning).map((s) => s.story);
	const briefing = root.querySelector('section.briefing');
	briefing?.querySelector('h3')?.remove();
	return {
		briefing: text(briefing),
		stories,
		watch: watchOf(root, [...morning, ...stories]),
		morning,
	};
}

/** 편집 단계에 보낼 글자 (본문 앞부분) */
export const storyText = (story: ParsedStory, max = 300) => {
	const body = story.blocks
		.flatMap((b) => (b.type === 'body' ? b.paragraphs : []))
		.map((p) => p.map((r) => r.text).join(''))
		.join(' ');
	return body.length > max ? `${body.slice(0, max)}…` : body;
};
