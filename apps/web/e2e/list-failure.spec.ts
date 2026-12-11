import { test, expect } from './support/fixtures';
import { SEEDED_NEWSLETTERS } from './support/db.mjs';

// #33: 목록을 더 불러오다 실패하면 화면 끝에 닿을 때마다 다시 요청해, 6초에 253번 요청했다
// #342: 첫 묶음은 서버가 받아 첫 HTML에 넣는다. 브라우저의 검색 요청이 모두 실패해도 목록이 보이고, 스크롤할 때마다 다시 요청하지 않는다.
// 서버가 첫 묶음을 못 받았을 때의 안내 · '다시 시도'(#340)는 브라우저에서 서버 요청을 막을 수 없어 단위 테스트(ListSection.test.tsx)에서 본다
test('목록 첫 묶음은 서버가 넣어 주고, 브라우저 요청이 실패해도 스크롤마다 다시 요청하지 않는다', async ({ page }) => {
	let requests = 0;
	// 목록은 검색 API로 불러온다 (#20)
	await page.route(/\/api\/newsletters\/search(\?|$)/, (route) => {
		requests += 1;
		return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"e2e"}' });
	});

	await page.goto('/articles');
	await expect(page.getByText(SEEDED_NEWSLETTERS[0].title).first()).toBeVisible();

	for (let i = 0; i < 5; i += 1) {
		await page.mouse.wheel(0, 3000);
		await page.waitForTimeout(300);
		await page.mouse.wheel(0, -500);
		await page.waitForTimeout(300);
	}
	// 첫 묶음은 요청하지 않는다. 다음 묶음이 있으면 한 번 시도하고, 실패한 뒤로는 더 요청하지 않는다
	expect(requests).toBeLessThanOrEqual(1);
	await expect(page.getByRole('heading', { name: '일시적인 오류가 발생했습니다' })).toHaveCount(0);
});
