import { HttpError } from '../http-error.js';

const seoulDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function todayInSeoul(now = new Date()) {
  const parts = seoulDate.formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function countWeekdays(startsOn: string, endsOn: string) {
  const first = Date.parse(`${startsOn}T00:00:00Z`);
  const last = Date.parse(`${endsOn}T00:00:00Z`);
  if (!Number.isFinite(first) || !Number.isFinite(last) || last < first) {
    throw new HttpError(400, 'INVALID_LEAVE_PERIOD', '종료일은 시작일과 같거나 이후여야 합니다.');
  }

  const day = 86_400_000;
  const span = (last - first) / day + 1;
  if (span > 366) throw new HttpError(400, 'INVALID_LEAVE_PERIOD', '한 신청의 기간은 366일 이하여야 합니다.');

  let weekdays = 0;
  for (let instant = first; instant <= last; instant += day) {
    const weekday = new Date(instant).getUTCDay();
    if (weekday >= 1 && weekday <= 5) weekdays++;
  }
  if (!weekdays) throw new HttpError(400, 'NO_WEEKDAYS', '기간에 평일이 한 날 이상 있어야 합니다.');
  return weekdays;
}

export function requireUpcoming(startsOn: string, allowToday: boolean) {
  const today = todayInSeoul();
  if (startsOn < today || (!allowToday && startsOn === today)) {
    throw new HttpError(409, 'LEAVE_ALREADY_STARTED', '휴가 시작일이 지났거나 이미 시작했습니다.');
  }
}
