import { expect, test } from 'vitest';
import { parseNeonDemoUrl } from '../../src/prepare-demo-db.js';

const direct = 'postgresql://demo:example@ep-demo-example.ap-southeast-1.aws.neon.tech/groupware_demo';

test('데모 전용 Neon 직접 연결에 서버 인증서 검증을 강제한다', () => {
  const url = parseNeonDemoUrl(direct + '?sslmode=require&ssl=false&uselibpqcompat=true');
  expect(url).toBe(direct + '?sslmode=verify-full');
});

test('Neon에서 복사한 psql 예시에서 연결 주소를 읽는다', () => {
  const copied = `${direct}?sslmode=require&channel_binding=require`;
  expect(parseNeonDemoUrl(` psql '${copied}' \n`)).toBe(direct + '?sslmode=verify-full');
  expect(parseNeonDemoUrl(`psql ${copied}`)).toBe(direct + '?sslmode=verify-full');
});

test('풀링 주소, 다른 DB 및 Neon을 닮은 비인가 호스트를 거부한다', () => {
  expect(() => parseNeonDemoUrl(direct.replace('ep-demo-example.', 'ep-demo-example-pooler.'))).toThrow('직접 연결');
  expect(() => parseNeonDemoUrl(direct.replace('/groupware_demo', '/neondb'))).toThrow('Database 목록에서 groupware_demo');
  expect(() => parseNeonDemoUrl(direct.replace('.neon.tech', '.neon.tech.example'))).toThrow('Neon 호스트');
  expect(() => parseNeonDemoUrl(direct.replace('demo:example@', 'demo@'))).toThrow('DB 비밀번호');
  expect(() => parseNeonDemoUrl('not a connection string')).toThrow('연결 주소');
});
