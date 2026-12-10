import { defineConfig, devices } from '@playwright/test';
import { E2E } from './e2e/support/env.mjs';

const CI = !!process.env.CI;
const PORT = new URL(E2E.webUrl).port;
/** CI에서 실패하면 결과물에 함께 올리는 기록 폴더 (.github/workflows/ci.yml의 e2e job) */
const LOG_DIR = 'e2e-logs';

/**
 * E2E는 실제 api(docker compose: api + MySQL + MongoDB)에 붙습니다. 실행 순서:
 *   1. apps/api: docker compose up -d (JWT_SECRET = E2E_JWT_SECRET)
 *   2. apps/web: npm run e2e:seed → npm run build → npm run e2e
 */
export default defineConfig({
	testDir: 'e2e',
	globalSetup: './e2e/global-setup.ts',
	// 테스트 사용자 하나를 함께 쓰므로 순서대로 실행한다
	workers: 1,
	fullyParallel: false,
	retries: CI ? 1 : 0,
	reporter: CI ? [['github'], ['html', { open: 'never' }]] : 'list',
	use: {
		baseURL: E2E.webUrl,
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure',
	},
	projects: [
		{ name: 'chromium', use: { ...devices['Desktop Chrome'] } },
		// Safari 엔진에서만 생기던 문제(#28)와 기본 탐색만 WebKit으로 한 번 더
		{ name: 'webkit', use: { ...devices['Desktop Safari'] }, testMatch: /(public|trial)\.spec\.ts/ },
	],
	webServer: {
		// CI에서는 웹 서버 출력(서버 렌더링 중 api 호출 실패 · 시간 초과 등)을 파일로 남긴다. Playwright 기본값은 버려서,
		// 가끔 실패하는 검색 테스트에서 서버가 5초 멈춘 까닭을 알 수 없었다
		command: CI
			? `mkdir -p ${LOG_DIR} && npm run start -- -p ${PORT} > ${LOG_DIR}/web.log 2>&1`
			: `npm run start -- -p ${PORT}`,
		url: E2E.webUrl,
		reuseExistingServer: !CI,
		env: { API_URL: E2E.apiUrl },
	},
});
