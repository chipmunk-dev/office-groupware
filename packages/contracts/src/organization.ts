import { z } from 'zod';

export const roleSchema = z.enum(['employee', 'manager', 'operator']);
export type Role = z.infer<typeof roleSchema>;

const emailSchema = z.string().trim().toLowerCase()
  .pipe(z.email('올바른 이메일 주소를 입력해 주세요.').max(254));
const nameSchema = z.string().trim().min(1, '이름을 입력해 주세요.').max(80);
const newPasswordSchema = z.string().min(12, '비밀번호는 12자 이상이어야 합니다.').max(128);

export const loginSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1, '비밀번호를 입력해 주세요.').max(128),
});

export const demoLoginSchema = z.strictObject({
  account: z.enum(['employee', 'manager', 'buyer']),
});

export const departmentSchema = z.strictObject({
  name: z.string().trim().min(1, '부서 이름을 입력해 주세요.').max(80),
});

const employeeFields = {
  email: emailSchema,
  name: nameSchema,
  departmentId: z.int().positive('부서를 선택해 주세요.'),
  role: roleSchema,
  active: z.boolean(),
  canPurchase: z.boolean().optional(),
};

export const createEmployeeSchema = z.strictObject({
  ...employeeFields,
  password: newPasswordSchema,
});

export const updateEmployeeSchema = z.strictObject({
  ...employeeFields,
  password: z.union([z.literal(''), newPasswordSchema]).optional()
    .transform((password) => password || undefined),
});
