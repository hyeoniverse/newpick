/**
 * 속보 판정 규칙 (호출 없음). 매시 수집한 새 기사 제목을 한 번에 모아 판정 모델에 묻고, 아주 엄격한 기준을 넘는 사건만 남긴다.
 * 남긴 속보는 잠깐(holdMinutes) 뒤 저절로 나간다: 속보는 빨라야 해서 관리자 승인을 기다리지 않고, 판정이 틀렸을 때만 그 사이에 막는다.
 * 속보는 정말 큰 일만: 계엄 · 전쟁 · 대형 참사, 전 국민에게 바로 영향을 주는 긴급 결정(수능 긴급 대책 등) 수준
 */
export const BREAKING_LIMITS = {
	/** 이 점수 이상만 후보 */
	minScore: 9,
	/** 한 번에 판정 모델에 보낼 기사 수 (새것부터) */
	maxArticles: 80,
	/** 한 번에 남길 사건 수 */
	maxEvents: 3,
	/** 이만큼 많은 언론사가 다룬 사건만 (한 곳만 다룬 '[속보]'는 속보가 아니다). 판정 모델이 묶은 기사의 언론사 수 */
	minOutlets: 3,
	/** 속보는 지금 일어난 일만: 보도한 지 이만큼 안의 기사만 판정에 보낸다 (분) */
	freshMinutes: 60,
	/**
	 * 사건이 알려진 지 freshMinutes 안이어야 속보: 그보다 앞서(knownHours 안) 나온 기사 가운데
	 * 이번 사건 기사와 제목이 이만큼 겹치는 것이 있으면 이미 알려진 일로 보고 뺀다 (기사 bigram 유사도).
	 * 같은 사건의 새 국면(선포 → 해제)은 제목이 달라 남는다
	 */
	knownHours: 24,
	knownSimilarity: 0.3,
	/** 이미 알려졌는지 견줄 앞선 기사 수 (최근 것부터) */
	knownArticles: 5000,
	/** 이만큼 지난 속보까지 판정 모델에 '이미 알린 소식'으로 보여 주고, 같은 소식인지 견준다 (시간) */
	dedupeHours: 48,
	/** 이만큼 지난 속보까지 판정 모델에 번호를 붙여 보여 주고, 같은 사건이 이어지는 소식(새 국면)이면 그 번호를 받아 한 사건으로 잇는다 (일). 지난 속보 화면이 사건별로 묶는다 */
	threadDays: 7,
	/** 판정 모델에 보여 줄 이미 알린 속보 수 (최근 것부터) */
	threadAlerts: 30,
	/** 이만큼 비슷하면 같은 소식 (한 줄 임베딩). 같은 사건이라도 새로 일어난 일이면 한 줄이 달라 다시 알릴 수 있다 */
	sameEvent: 0.8,
	/** 관련 기사로 남길 수 */
	articles: 5,
	/** 판정 뒤 이만큼 기다렸다가 저절로 보낸다: 그 사이 관리자가 '보내지 않기'로 막을 수 있다 (분) */
	holdMinutes: 5,
	/** 밤 (KST, 시): 이 사이에는 '밤에도 바로 받기'를 켠 사람에게만 바로 보내고, 나머지는 아침(nightEnd시)에 */
	nightStart: 22,
	nightEnd: 7,
	/** 보낼 시각이 이만큼 지났으면(서버가 멈춰 있었음 등) 메일은 보내지 않는다: 늦은 속보는 속보가 아니다 (시간) */
	staleHours: 1,
	/**
	 * 밤에 미룬 속보를 아침에 보내는 것은 감지한 지 이만큼 안일 때만 (시간). '밤에도 바로 받기'를 끈 사람은
	 * 밤사이 속보를 아침에 받는다 (판정할 때는 알려진 지 1시간 안인 일이었다). 서버가 오래 멈췄다 켜진 경우만 막는다
	 */
	morningHours: 12,
};

/** 지금이 밤인가 (KST) */
export function isNight(now: Date) {
	const hour = Number(
		new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', hour: 'numeric', hourCycle: 'h23' }).format(now),
	);
	return hour >= BREAKING_LIMITS.nightStart || hour < BREAKING_LIMITS.nightEnd;
}

/** 판정에 보낼 기사 */
export type BreakingInput = { title: string; link: string; source: string; category: string; image?: string };

export const BREAKING_SYSTEM =
	'You are a very strict Korean news desk chief. You decide whether any event deserves a breaking-news alert sent to every subscriber. Almost nothing does. Reply in Korean.';

/** 이미 알린 속보: 한 줄과 알린 날 ('12월 2일') */
export type SentAlert = { headline: string; day: string };

/** sent: 최근에 이미 알린 속보 (같은 소식을 다시 알리지 않게, 같은 사건이 이어지면 그 번호로 잇게). 번호는 S1부터 */
export const breakingPrompt = (articles: BreakingInput[], sent: SentAlert[] = []) =>
	[
		`방금 수집한 기사 제목입니다 (모두 보도한 지 ${BREAKING_LIMITS.freshMinutes}분 안).`,
		...articles.map((a, i) => `[${i + 1}] (${a.category}) ${a.title}`),
		'',
		...(sent.length
			? [
					`최근 ${BREAKING_LIMITS.threadDays}일 동안 이미 알린 속보입니다.`,
					...sent.map((alert, i) => `[S${i + 1}] (${alert.day}) ${alert.headline}`),
					'',
				]
			: []),
		'같은 사건을 다룬 기사는 하나로 묶고, 사건마다 속보 점수를 매깁니다.',
		`- 속보는 사건이 일어나거나 처음 알려진 지 ${BREAKING_LIMITS.freshMinutes}분 안인 일만입니다. 기사가 방금 나왔어도 그 전에 이미 알려진 일(어제 · 며칠 전 일, 이미 보도된 일의 정리 · 해설 · 분석 · 반응 · 뒤늦은 보도)은 8 이하.`,
		'- 이미 알린 속보와 같은 소식(같은 사건의 같은 내용)은 점수와 상관없이 돌려주지 않습니다. 표현만 다르거나 반응 · 여파 · 해설을 전하는 기사도 같은 소식입니다.',
		'- 같은 사건이라도 새로 일어난 일(선포 → 해제, 발생 → 사망자 수 크게 늘어남, 표결 → 가결처럼 국면이 바뀜)은 다른 소식이라 다시 매길 수 있습니다. 이때 headline에는 새로 일어난 일을 씁니다.',
		'- 10: 나라의 체계가 흔들리는 일. 계엄 선포, 전쟁 · 무력 충돌 발발, 대통령 탄핵 · 유고, 수백 명 이상이 숨진 대형 참사',
		'- 9: 전 국민의 생활에 바로 영향을 주는 긴급한 결정 · 사건. 수능 등 국가 시험의 긴급 대책, 전국 단위 긴급 조치(휴교 · 이동 제한 등), 증시 서킷브레이커 발동',
		'- 8 이하: 그 밖의 모든 주요 뉴스. 정책 발표, 예정된 선거 · 회의 결과, 기업 실적 · 인수, 일반 사건사고, 유명인 소식, 해외의 큰 뉴스라도 한국 생활에 바로 영향이 없으면 8 이하',
		'- 제목에 [속보]가 붙어 있어도 아래는 모두 8 이하입니다.',
		'  · 증시: 사이드카 발동, 지수 급등락 (서킷브레이커만 9)',
		'  · 수사 · 재판: 압수수색, 소환, 기소, 구속, 판결 선고 (전직 대통령 · 고위 인사라도)',
		'  · 정치: 탄핵 · 법안의 논의 · 발의 · 예고, 정당 · 국회 공방 (실제로 가결 · 선포된 것만 9 이상)',
		'  · 파업 · 협상: 예고, 교섭 결렬, 막판 협상 (전국 교통이 실제로 멈춘 것만 9)',
		'  · 사건사고: 화재 · 흉기 난동 · 교통사고 등 한 지역의 사고 (수백 명이 숨진 참사만 10)',
		'  · 해킹 · 개인정보 유출, 감염병 유행 소식, 주변국 군용기 · 군함 움직임 (실제 무력 충돌만 10)',
		'- 애매하면 낮게 매깁니다. 대부분의 시간에는 9 이상이 하나도 없습니다.',
		`- 9 이상인 사건만 최대 ${BREAKING_LIMITS.maxEvents}개 돌려줍니다. 없으면 빈 배열.`,
		"- headline: 무슨 일이 일어났는지 40자 안팎의 신문 제목. 명사로 끝내고(…선포 · …발동 · …가결) 마침표 · 말머리([속보]) · '~했다' · '및'은 쓰지 않습니다. 예: 대통령, 비상계엄 선포",
		'- reason: 구독자에게 그대로 보이는 두 문장. 첫 문장은 무슨 일인지(누가 · 무엇을 · 어디서) 제목보다 조금 더 자세히, 둘째 문장은 왜 중요한지(생활 · 나라 · 정세에 주는 영향).',
		"  · 점수 · 판정 같은 내부 판단은 쓰지 않습니다 ('속보로 분류합니다 · 속보로 판단합니다 · 속보 기준에 해당합니다' 금지).",
		"  · 모든 문장을 '~합니다 · ~입니다'로 끝냅니다 ('~임 · ~함 · ~했다'는 쓰지 않음).",
		'  · 예: 대통령이 오늘 밤 전국에 비상계엄을 선포했습니다. 헌정 질서가 멈춘 일이라 전 국민의 생활에 바로 영향을 줍니다.',
		'- items: 그 사건을 다룬 기사 번호.',
		'- follows: 이미 알린 속보 가운데 이 사건이 이어지는 것이 있으면 그 번호(S 뒤의 숫자). 같은 사람 · 같은 일의 다음 국면(방문 출발 → 도착 → 정상회담, 파업 예고 → 결렬 → 돌입)만 잇고, 분야 · 낱말만 같은 다른 사건(다른 날의 증시 급등락, 다른 곳의 사고)은 0. 없으면 0.',
		'- 기사 제목에 있는 사실만 씁니다.',
	].join('\n');

export const BREAKING_SCHEMA = {
	type: 'object',
	properties: {
		events: {
			type: 'array',
			items: {
				type: 'object',
				properties: {
					score: { type: 'integer' },
					headline: { type: 'string' },
					reason: { type: 'string' },
					items: { type: 'array', items: { type: 'integer' } },
					follows: { type: 'integer' },
				},
				required: ['score', 'headline', 'reason', 'items', 'follows'],
				additionalProperties: false,
			},
		},
	},
	required: ['events'],
	additionalProperties: false,
};

export type BreakingEvent = {
	score: number;
	headline: string;
	reason: string;
	articles: BreakingInput[];
	/** 이어지는 이미 알린 속보 (sent의 0부터 센 자리). 새 사건이면 null */
	follows: number | null;
};

/**
 * 사용자에게 보이는 속보 설명으로 다듬기: 판정 말('…속보로 분류합니다')을 빼고(dropVerdict),
 * 문장 끝의 '~임 · ~함 · ~했다' 같은 말투 → '~입니다 · ~합니다' (판정 모델이 말투를 섞어 쓴 것을 맞춘다).
 * 저장할 때와 보여 줄 때 모두 거쳐, 예전에 저장된 속보도 바로 고쳐 보인다
 */
const ENDINGS: [RegExp, string][] = [
	[/있음$/, '있습니다'],
	[/없음$/, '없습니다'],
	[/(이)?임$/, '입니다'],
	[/됨$/, '됩니다'],
	[/함$/, '합니다'],
	[/했다$/, '했습니다'],
	[/됐다$/, '됐습니다'],
	[/된다$/, '됩니다'],
	[/한다$/, '합니다'],
	[/있다$/, '있습니다'],
	[/없다$/, '없습니다'],
	[/이다$/, '입니다'],
	[/줌$/, '줍니다'],
];
/**
 * 판정 말: '…속보로 분류합니다 · 속보로 판단합니다 · 속보 기준에 해당합니다'처럼 우리가 속으로 따질 일을 사용자에게 보이지 않게.
 * '…중대한 변수이므로 속보로 분류합니다'처럼 앞에 까닭이 붙어 있으면 까닭만 남겨 맺고('…중대한 변수입니다'), 판정 말뿐인 문장은 뺀다
 */
const VERDICT =
	/속보\s*(로|에|의)?\s*(분류|판단|판정|선정|지정|보냅|보낸|알립|알린|발송|해당|가치|기준|점수|대상|요건)/;
const BECAUSE: [RegExp, string][] = [
	[/(있으므로|있기\s*때문에|있어서)$/, '있습니다'],
	[/(없으므로|없기\s*때문에|없어서)$/, '없습니다'],
	[/(하므로|하기\s*때문에|하여|해서)$/, '합니다'],
	[/(되므로|되기\s*때문에|되어|돼서)$/, '됩니다'],
	[/주므로$/, '줍니다'],
	[/(이므로|이기\s*때문에|이라서|이어서|므로|기\s*때문에|라서)$/, '입니다'],
];
function dropVerdict(body: string) {
	const at = body.search(VERDICT);
	if (at < 0) return body;
	const head = body
		.slice(0, at)
		.replace(/[\s,]+$/, '')
		.trim();
	const rule = BECAUSE.find(([pattern]) => pattern.test(head));
	return rule ? head.replace(rule[0], rule[1]) : '';
}

export function politeReason(text: string) {
	return text
		.trim()
		.split(/(?<=[.!?])\s+/)
		.map((sentence) => {
			const body = dropVerdict(sentence.replace(/[.!?]+$/, '').trim());
			if (!body) return '';
			if (/(니다|세요|까요)$/.test(body)) return `${body}.`;
			const rule = ENDINGS.find(([pattern]) => pattern.test(body));
			return `${rule ? body.replace(rule[0], rule[1]) : body}.`;
		})
		.filter(Boolean)
		.join(' ');
}

/** 속보 한 줄: 말머리([속보]) · 끝 마침표를 뺀다 */
export function cleanHeadline(text: string) {
	return text
		.replace(/^\s*[[(【]\s*(속보|단독|긴급)\s*[\])】]\s*/, '')
		.replace(/\s+/g, ' ')
		.replace(/[.。]+$/, '')
		.trim();
}

/**
 * 판정 결과 → 기준을 넘는 사건 (점수 · 한 줄이 이상하거나 다룬 언론사가 minOutlets곳보다 적으면 뺀다), 점수 높은 순.
 * sentCount: 판정 모델에 보여 준 이미 알린 속보 수 (follows가 그 안의 번호일 때만 잇는다)
 */
export function eventsFrom(raw: unknown, articles: BreakingInput[], sentCount = 0): BreakingEvent[] {
	const events = (raw as { events?: unknown[] })?.events;
	if (!Array.isArray(events)) return [];
	return events
		.flatMap((e) => {
			const item = e as { score?: unknown; headline?: unknown; reason?: unknown; items?: unknown; follows?: unknown };
			const score = Number(item.score);
			const headline = typeof item.headline === 'string' ? cleanHeadline(item.headline).slice(0, 200) : '';
			const reason = typeof item.reason === 'string' ? politeReason(item.reason).slice(0, 1000) : '';
			const picked = Array.isArray(item.items)
				? [...new Set(item.items.map(Number))]
						.filter((n) => Number.isInteger(n) && n >= 1 && n <= articles.length)
						.map((n) => articles[n - 1])
				: [];
			const outlets = new Set(picked.map((a) => a.source)).size;
			if (!Number.isFinite(score) || score < BREAKING_LIMITS.minScore || score > 10 || !headline) return [];
			if (outlets < BREAKING_LIMITS.minOutlets) return [];
			const follows = Number(item.follows);
			return [
				{
					score,
					headline,
					reason,
					articles: picked.slice(0, BREAKING_LIMITS.articles),
					follows: Number.isInteger(follows) && follows >= 1 && follows <= sentCount ? follows - 1 : null,
				},
			];
		})
		.sort((a, b) => b.score - a.score)
		.slice(0, BREAKING_LIMITS.maxEvents);
}
