import { createEmployeeSchema } from '@groupware/contracts';
import { parseNeonDemoUrl, prepareDemoDatabase } from './prepare-demo-db.js';

const connectionString = parseNeonDemoUrl(process.env.DATABASE_URL);
const password = createEmployeeSchema.shape.password.safeParse(process.env.DEMO_SEED_PASSWORD);
if (!password.success) throw new Error('데모 비밀번호는 12~128자로 지정해 주세요.');

const result = await prepareDemoDatabase(connectionString, password.data);
console.log(`DB 준비 확인 · 적용한 마이그레이션 ${result.applied}건 · ${result.seeded ? '가상 계정 3개 생성' : '기존 데모 계정 유지'}`);
