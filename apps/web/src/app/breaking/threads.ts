import type { BreakingArchiveItem } from '@newpick/shared';
import { kstDayKey, kstDayLabel } from './time';

/** 사건 하나: 같은 사건(thread)의 속보, 새것부터. 맨 앞이 지금 국면 */
export type BreakingThread = { key: number; alerts: BreakingArchiveItem[] };

/** 하루: 그날 마지막 속보가 나온 사건들, 새것부터. count: 그 사건들의 속보 가운데 그날 나온 것 */
export type BreakingDay = { key: string; label: string; threads: BreakingThread[]; count: number };

/**
 * 지난 속보를 날짜별 · 사건별로: 같은 사건의 속보는 한 묶음이 되어 그 사건의 가장 새 속보가 나온 날 아래에 한 번만 놓인다.
 * 앞선 속보가 다른 날이어도 그 묶음 안에 날짜와 함께 보인다. items는 새것부터 (api 순서)
 */
export function groupBreaking(items: BreakingArchiveItem[]): BreakingDay[] {
	const sorted = [...items].sort((a, b) => b.detectedAt.localeCompare(a.detectedAt));
	const threads = new Map<number, BreakingThread>();
	for (const item of sorted) {
		const thread = threads.get(item.thread);
		if (thread) thread.alerts.push(item);
		else threads.set(item.thread, { key: item.thread, alerts: [item] });
	}
	const days: BreakingDay[] = [];
	// Map은 넣은 순서를 지킨다: 사건은 가장 새 속보 순
	for (const thread of threads.values()) {
		const latest = thread.alerts[0].detectedAt;
		const key = kstDayKey(latest);
		const last = days.at(-1);
		if (last?.key === key) last.threads.push(thread);
		else days.push({ key, label: kstDayLabel(latest), threads: [thread], count: 0 });
	}
	for (const day of days)
		day.count = day.threads.flatMap((t) => t.alerts).filter((a) => kstDayKey(a.detectedAt) === day.key).length;
	return days;
}
