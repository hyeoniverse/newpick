import { cleanup, render, screen } from '@testing-library/react';
import type { BreakingArchiveItem } from '@newpick/shared';
import { afterEach, describe, expect, it } from 'vitest';
import BreakingDays, { Timeline } from './_components/BreakingThreads';
import { groupBreaking } from './threads';

afterEach(cleanup);

const alert = (id: number, detectedAt: string, thread = id): BreakingArchiveItem => ({
	id,
	headline: `속보 ${id}`,
	reason: `이유 ${id}`,
	articles: [],
	detectedAt,
	image: null,
	thread,
});

// 새것부터 (api 순서). 44 → 52 → 55는 한 사건, 날짜는 KST
const items = [
	alert(55, '2026-12-02T15:02:00Z', 44), // 12월 3일 0:02
	alert(53, '2026-12-02T11:04:00Z'), // 12월 2일 20:04
	alert(52, '2026-12-01T18:02:00Z', 44), // 12월 2일 3:02
	alert(44, '2026-11-30T17:03:00Z'), // 12월 1일 2:03
];

describe('지난 속보: 날짜별 · 사건별', () => {
	it('같은 사건은 가장 새 속보가 나온 날 아래 한 묶음으로 한 번만, 날짜는 KST, 그날 나온 속보 수', () => {
		const days = groupBreaking(items);
		expect(days.map((d) => [d.key, d.label, d.count, d.threads.map((t) => t.alerts.map((a) => a.id))])).toEqual([
			['2026-12-03', '12월 3일 목요일', 1, [[55, 52, 44]]],
			['2026-12-02', '12월 2일 수요일', 1, [[53]]],
		]);
	});

	it('사건마다: 가장 새 속보를 크게, 이어진 속보 수, 앞선 속보는 날짜와 함께 각 속보로 잇는다', () => {
		render(<BreakingDays days={groupBreaking(items)} />);
		expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
			'12월 3일 목요일',
			'12월 2일 수요일',
		]);
		expect(screen.getByText(/이어진 속보 3건/)).toBeTruthy();
		expect(screen.getByRole('link', { name: /속보 55/ }).getAttribute('href')).toBe('/breaking/55');
		// 다른 날의 앞선 속보는 날짜까지
		expect(screen.getByRole('link', { name: /12월 1일 오전 2:03\s*속보 44/ }).getAttribute('href')).toBe(
			'/breaking/44',
		);
		// 혼자인 사건은 이어진 속보 표시가 없다 (상자 없이 선으로만 나눈다)
		expect(screen.getAllByText(/이어진 속보/)).toHaveLength(1);
	});

	it('속보 하나 화면의 흐름: 지금 보는 속보는 링크 없이 표시한다', () => {
		const flow = items.filter((i) => i.thread === 44);
		render(<Timeline alerts={flow} current={52} />);
		expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/breaking/55', '/breaking/44']);
		expect(screen.getByText(/지금 보는 속보/).closest('[aria-current="page"]')?.textContent).toContain('속보 52');
	});
});
