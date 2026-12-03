-- 속보를 사건별로 잇기: 같은 사건의 맨 처음 속보 id (null이면 이 속보가 사건의 처음)
ALTER TABLE `breaking_alerts` ADD COLUMN `threadId` INTEGER NULL;

-- 이미 나간 속보 가운데 분명히 같은 사건인 것을 잇는다 (운영 데이터, 2026-12-04 기준).
-- 한 줄 앞부분까지 맞을 때만 바꿔, 다른 데이터베이스(로컬 등)의 같은 번호 행은 건드리지 않는다
-- 서울 지하철 파업 협상: 1 → 3 → 6
UPDATE `breaking_alerts` SET `threadId` = 1 WHERE `id` = 3 AND `headline` LIKE '서울 지하철 출근길 파업%';
UPDATE `breaking_alerts` SET `threadId` = 1 WHERE `id` = 6 AND `headline` LIKE '서울 지하철 노사 최종교섭%';
-- 한동훈 자료유출 의혹 법무부 · 공소청 압수수색: 27 → 34
UPDATE `breaking_alerts` SET `threadId` = 27 WHERE `id` = 34 AND `headline` LIKE '경찰, 법무부와 공소청 압수수색%';
-- 조희대 대법원장 탄핵: 36 → 40
UPDATE `breaking_alerts` SET `threadId` = 36 WHERE `id` = 40 AND `headline` LIKE '조희대 대법원장 탄핵%';
-- 코스피 급등 · 매수 사이드카 (11월 30일): 41 → 46
UPDATE `breaking_alerts` SET `threadId` = 41 WHERE `id` = 46 AND `headline` LIKE '코스피 6.21% 급등%';
-- 김정은 중국 방문: 44 → 52 → 55
UPDATE `breaking_alerts` SET `threadId` = 44 WHERE `id` = 52 AND `headline` LIKE '북한 김정은 위원장 탑승 추정 열차%';
UPDATE `breaking_alerts` SET `threadId` = 44 WHERE `id` = 55 AND `headline` LIKE '김정은 전용열차 베이징 출발%';
