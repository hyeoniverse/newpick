import { AuthService } from '../auth.service';
import { FoldersService } from 'src/mypage/folders.service';
import { HighlightsService } from 'src/mypage/highlights.service';
import { BookmarksService } from 'src/mypage/bookmarks.service';
import { MyMailsService } from 'src/mypage/my-mails.service';
import { TagFollowsService } from 'src/mypage/tag-follows.service';
import { FollowsService } from 'src/follows/follows.service';

/**
 * 두 계정 점검 (#343): A가 자기 로그인으로 B의 번호(id)를 넣어 바꾸거나 지워 보고, B의 것이 그대로인지 본다.
 * 서비스는 진짜를 쓰고 DB만 메모리로 흉내 낸다: where에 사용자 조건이 빠지면 B의 줄이 실제로 바뀌어 테스트가 깨진다.
 * (흉내 DB는 같음 · in · NOT만 안다. 서비스가 그 밖의 조건을 쓰면 여기를 넓힌다)
 */

type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

function matches(row: Row, where: Where = {}): boolean {
	return Object.entries(where).every(([key, cond]) => {
		if (key === 'NOT') return !matches(row, cond as Where);
		if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
			const { in: list } = cond as { in?: unknown[] };
			if (list) return list.includes(row[key]);
			// userId_sentAt 같은 묶은 고유 키
			return matches(row, cond as Where);
		}
		const value = row[key];
		if (value instanceof Date && cond instanceof Date) return value.getTime() === cond.getTime();
		return value === cond;
	});
}

function table(rows: Row[]) {
	const find = (where?: Where) => rows.filter((r) => matches(r, where));
	return {
		rows,
		findFirst: async ({ where }: { where?: Where }) => find(where)[0] ?? null,
		findUnique: async ({ where }: { where?: Where }) => find(where)[0] ?? null,
		findMany: async ({ where }: { where?: Where } = {}) => find(where),
		count: async ({ where }: { where?: Where } = {}) => find(where).length,
		update: async ({ where, data }: { where: Where; data: Row }) => {
			const row = find(where)[0];
			if (!row) throw new Error('없는 줄');
			return Object.assign(row, data);
		},
		updateMany: async ({ where, data }: { where: Where; data: Row }) => {
			const found = find(where);
			found.forEach((row) => Object.assign(row, data));
			return { count: found.length };
		},
		delete: async ({ where }: { where: Where }) => {
			const row = find(where)[0];
			if (!row) throw new Error('없는 줄');
			rows.splice(rows.indexOf(row), 1);
			return row;
		},
		deleteMany: async ({ where }: { where: Where }) => {
			const found = find(where);
			found.forEach((row) => rows.splice(rows.indexOf(row), 1));
			return { count: found.length };
		},
		upsert: async ({ where, create, update }: { where: Where; create: Row; update: Row }) => {
			const row = find(where)[0];
			if (row) return Object.assign(row, update);
			rows.push(create);
			return create;
		},
	};
}

const A = 1;
const B = 2;
const SENT_TO_B = new Date('2026-12-01T07:00:00Z');

function fakeDb() {
	return {
		user: table([
			{ id: A, email: 'a@example.com' },
			{ id: B, email: 'b@example.com' },
		]),
		folder: table([
			{ id: 10, userId: A, name: 'A 폴더' },
			{ id: 20, userId: B, name: 'B 폴더' },
		]),
		highlight: table([
			{ id: 100, userId: A, folderId: null, starred: false, note: null },
			{ id: 200, userId: B, folderId: 20, starred: false, note: 'B 메모' },
		]),
		bookmark: table([
			{ userId: A, newsletterId: 7, folderId: null },
			{ userId: B, newsletterId: 7, folderId: 20 },
		]),
		emailArchive: table([{ id: 1, email: 'b@example.com', sentAt: SENT_TO_B, newsletterId: 7 }]),
		mailMark: table([{ userId: B, sentAt: SENT_TO_B, starred: true, folderId: 20 }]),
		storyFollow: table([{ id: 300, userId: B, newsletterId: 7, storyIndex: 0, keptAt: null }]),
		tagFollow: table([{ userId: B, tag: '반도체' }]),
		oAuthToken: table([
			// prevHash가 비면 '지금 이 기기'(토큰 없음 = null)와 같아 보여 지울 후보에서 빠지므로 값을 채운다
			{ id: 400, userId: A, tokenHash: 'a', prevHash: 'a0' },
			{ id: 500, userId: B, tokenHash: 'b', prevHash: 'b0' },
		]),
		$transaction: (ops: Promise<unknown>[]) => Promise.all(ops),
	};
}

describe('두 계정: A는 B의 것을 바꾸거나 지울 수 없다 (#343)', () => {
	let db: ReturnType<typeof fakeDb>;
	let before: string;
	const prisma = () => db as never;
	/** B의 줄만 모아 비교 (A 자신의 줄은 바뀌어도 된다) */
	const snapshotOfB = () =>
		JSON.stringify(
			Object.fromEntries(
				Object.entries(db)
					.filter(([, t]) => typeof t === 'object' && 'rows' in t)
					.map(([name, t]) => [
						name,
						(t as { rows: Row[] }).rows.filter((r) => r.userId === B || r.email === 'b@example.com'),
					]),
			),
		);

	beforeEach(() => {
		db = fakeDb();
		before = snapshotOfB();
	});
	afterEach(() => expect(snapshotOfB()).toBe(before));

	it('폴더: 이름 바꾸기 · 지우기 · 내 폴더 안의 것을 B 폴더로 옮기며 지우기', async () => {
		const folders = new FoldersService(prisma());
		await expect(folders.rename(A, 20, '바꿈')).rejects.toThrow();
		await expect(folders.remove(A, 20)).rejects.toThrow();
		await expect(folders.remove(A, 20, { contents: 'delete' })).rejects.toThrow();
		await expect(folders.remove(A, 10, { contents: 'move', to: 20 })).rejects.toThrow();
	});

	it('스크랩: 고치기 · 지우기 · 여러 개 지우기 · 한꺼번에 바꾸기 · B 폴더로 옮기기', async () => {
		const highlights = new HighlightsService(prisma());
		await expect(highlights.update(A, 200, { note: '바꿈', starred: true })).rejects.toThrow();
		await expect(highlights.remove(A, 200)).rejects.toThrow();
		await expect(highlights.removeMany(A, [200])).resolves.toEqual({ count: 0 });
		await expect(highlights.bulk(A, { ids: [200], action: 'star' } as never)).resolves.toEqual({ count: 0 });
		await expect(highlights.bulk(A, { ids: [100], action: 'move', folderId: 20 } as never)).rejects.toThrow();
	});

	it('북마크: 같은 뉴스레터를 B도 북마크했어도 A의 것만 옮기고, B 폴더로는 못 옮긴다', async () => {
		const bookmarks = new BookmarksService(prisma());
		await expect(bookmarks.moveBookmarks(A, [7], null)).resolves.toEqual({ count: 1 });
		await expect(bookmarks.moveBookmarks(A, [7], 20)).rejects.toThrow();
	});

	it('받은 메일: B만 받은 메일에 표시할 수 없고, B 폴더로 옮길 수 없다', async () => {
		const mails = new MyMailsService(prisma(), {} as never);
		await expect(mails.markMail(A, SENT_TO_B, { starred: false })).rejects.toThrow();
		await expect(mails.markMail(A, SENT_TO_B, { folderId: 20 })).rejects.toThrow();
	});

	it('사건 지켜보기: 그만 지켜보기 · 계속 지켜보기', async () => {
		const follows = new FollowsService(prisma(), {} as never, {} as never);
		await expect(follows.unfollow(A, 300)).rejects.toThrow();
		await expect(follows.keep(A, 300)).rejects.toThrow();
	});

	it('태그 팔로우: B가 팔로우한 태그를 A가 풀어도 B의 것은 그대로', async () => {
		const tags = new TagFollowsService(prisma(), {} as never);
		await tags.unfollow(A, '반도체');
		expect(db.tagFollow.rows).toEqual([{ userId: B, tag: '반도체' }]);
	});

	it('로그인한 기기: B의 세션 번호로 로그아웃시킬 수 없다', async () => {
		const auth = new AuthService({} as never, prisma());
		await expect(auth.removeSessionById(A, 500, 'A의 지금 토큰')).resolves.toBe(0);
		await expect(auth.removeOtherSessions(A, 'A의 지금 토큰')).resolves.toBe(1);
	});
});
