import { expect, test } from 'vitest';
import { countWeekdays, todayInSeoul } from '../../src/leave/dates.js';

test('한국 날짜는 UTC 오후 3시에 다음 날로 바뀐다', () => {
  expect(todayInSeoul(new Date('2026-12-31T14:59:59Z'))).toBe('2026-12-31');
  expect(todayInSeoul(new Date('2026-12-31T15:00:00Z'))).toBe('2027-01-01');
});

test('날짜 양끝을 포함하고 토요일과 일요일을 차감 일수에서 제외한다', () => {
  expect(countWeekdays('2027-03-05', '2027-03-08')).toBe(2);
  expect(countWeekdays('2027-03-05', '2027-03-05')).toBe(1);
});

test('주말만 포함한 기간, 역순 범위, 366일을 초과한 기간을 거부한다', () => {
  expect(() => countWeekdays('2027-03-06', '2027-03-07')).toThrow('평일');
  expect(() => countWeekdays('2027-03-08', '2027-03-05')).toThrow('종료일');
  expect(() => countWeekdays('2027-01-01', '2028-01-02')).toThrow('366일');
});
