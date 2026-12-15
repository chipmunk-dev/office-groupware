BEGIN;

-- Serialize with employee writes and other sample loads.
SELECT pg_advisory_xact_lock(1742, 2);

DO $demo$
DECLARE
  staff_id integer;
  manager_id integer;
  buyer_id integer;
  demo_department_id integer;
  sample record;
  approval_id integer;
  office_today date := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date;
  approved_start date;
  approved_end date;
  pending_date date;
  draft_date date;
  sample_batch constant text := 'office-demo-v1';
BEGIN
  SELECT employee.id, manager.id, buyer.id, employee.department_id
  INTO staff_id, manager_id, buyer_id, demo_department_id
  FROM public.employees employee
  JOIN public.employees manager ON manager.department_id = employee.department_id
  JOIN public.employees buyer ON buyer.department_id = employee.department_id
  WHERE employee.email = 'employee@portfolio.example' AND employee.role = 'employee' AND employee.active
    AND manager.email = 'manager@portfolio.example' AND manager.role = 'manager' AND manager.active
    AND buyer.email = 'buyer@portfolio.example' AND buyer.role = 'operator' AND buyer.active AND buyer.can_purchase
    AND (SELECT count(*) FROM public.employees) = 3;
  IF NOT FOUND THEN
    RAISE EXCEPTION '같은 부서의 활성 가상 직원·팀장·구매 담당자 3개가 있는 데모 DB에서만 실행할 수 있습니다.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.approval_events
    WHERE action = 'create' AND changes->>'demoBatch' = sample_batch) THEN
    RAISE NOTICE '예시 데이터가 이미 있습니다.';
    RETURN;
  END IF;

  FOR sample IN
    SELECT * FROM (VALUES
      ('교육장 HDMI 허브', 3, 39000, 2, '사내 교육 노트북을 화면에 연결할 허브입니다.', 'approved', 4, 108000, NULL),
      ('무선 프레젠터 추가 구매', 2, 62000, 9, '발표 장비 여분을 준비하려고 합니다.', 'rejected', 3, NULL, '현재 대여용 장비 재고를 먼저 확인해 주세요.'),
      ('신입 온보딩용 노트북 스탠드', 3, 35000, 14, '신규 입사자 좌석을 미리 준비합니다.', 'draft', 1, NULL, NULL),
      ('공용 모니터 암', 4, 67000, 12, '공용 좌석의 모니터 높이를 조절할 수 있도록 설치합니다.', 'approved', 3, NULL, NULL),
      ('상담실 유선 헤드셋', 3, 59000, 8, '고객 상담 중 발생하는 주변 소음을 줄이기 위한 장비입니다.', 'pending', 2, NULL, NULL),
      ('회의실 화이트보드', 1, 87000, 10, '주간 회의에서 업무 우선순위와 진행 상황을 공유합니다.', 'pending', 2, NULL, NULL)
    ) AS fixtures(item_name, quantity, unit_price, days_until_needed, reason, status, version, actual_amount, rejection_reason)
  LOOP
    INSERT INTO public.approval_documents (kind, author_id, department_id, approver_id, status, version)
    VALUES ('purchase', staff_id, demo_department_id,
      CASE WHEN sample.version > 1 THEN manager_id END, sample.status, sample.version)
    RETURNING id INTO approval_id;

    INSERT INTO public.purchase_requests (document_id, item_name, quantity, estimated_unit_price, needed_on, reason)
    VALUES (approval_id, sample.item_name, sample.quantity, sample.unit_price,
      office_today + sample.days_until_needed, sample.reason);

    INSERT INTO public.approval_events (document_id, version, actor_id, action, previous_status, next_status, changes)
    SELECT approval_id, event.version, event.actor_id, event.action, event.previous_status, event.next_status, event.changes
    FROM (VALUES
      (1, staff_id, 'create', NULL, 'draft', jsonb_build_object('demoBatch', sample_batch,
        'itemName', sample.item_name, 'quantity', sample.quantity, 'estimatedUnitPrice', sample.unit_price,
        'neededOn', office_today + sample.days_until_needed, 'reason', sample.reason)),
      (2, staff_id, 'submit', 'draft', 'pending', jsonb_build_object(
        'approverId', manager_id, 'departmentId', demo_department_id)),
      (3, manager_id, CASE WHEN sample.status = 'rejected' THEN 'reject' ELSE 'approve' END, 'pending', sample.status,
        CASE WHEN sample.status = 'rejected' THEN jsonb_build_object('reason', sample.rejection_reason) ELSE '{}'::jsonb END),
      (4, buyer_id, 'complete', 'approved', 'approved', jsonb_build_object(
        'purchasedOn', office_today - 2, 'actualAmount', sample.actual_amount))
    ) AS event(version, actor_id, action, previous_status, next_status, changes)
    WHERE event.version <= sample.version;

    IF sample.actual_amount IS NOT NULL THEN
      INSERT INTO public.purchase_fulfillments (document_id, purchased_on, actual_amount, completed_by)
      VALUES (approval_id, office_today - 2, sample.actual_amount, buyer_id);
    END IF;
  END LOOP;

  -- The balance row remains locked while locating and approving an available period.
  WITH grants(account_id, days) AS (VALUES (staff_id, 15), (manager_id, 15), (buyer_id, 12)),
  adjusted AS (
    INSERT INTO public.leave_balances AS balance (employee_id, days)
    SELECT account_id, days FROM grants
    ON CONFLICT ON CONSTRAINT leave_balances_pkey DO UPDATE SET days = balance.days + EXCLUDED.days
    RETURNING balance.employee_id
  )
  INSERT INTO public.leave_ledger (employee_id, actor_id, kind, delta)
  SELECT account_id, buyer_id, 'grant', grants.days
  FROM grants JOIN adjusted ON adjusted.employee_id = grants.account_id;

  WITH weekdays AS (
    SELECT office_today + days_ahead AS day
    FROM generate_series(1, 90) AS days_ahead
    WHERE EXTRACT(ISODOW FROM office_today + days_ahead) BETWEEN 1 AND 5
  ),
  work_periods AS (
    SELECT day, LEAD(day, 1) OVER (ORDER BY day) AS next_day,
      LEAD(day, 3) OVER (ORDER BY day) AS later_day, LEAD(day, 5) OVER (ORDER BY day) AS last_day
    FROM weekdays
  )
  SELECT day, next_day, later_day, last_day INTO approved_start, approved_end, pending_date, draft_date
  FROM work_periods
  WHERE last_day IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.leave_requests leave
    JOIN public.approval_documents document ON document.id = leave.document_id
    WHERE document.author_id = staff_id AND document.status = 'approved'
      AND leave.starts_on <= work_periods.last_day AND leave.ends_on >= work_periods.day
  )
  ORDER BY day LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION '기존 휴가와 겹치지 않는 데모 일정을 찾지 못했습니다.';
  END IF;

  FOR sample IN
    SELECT * FROM (VALUES
      (approved_start, approved_end, 2, '가족 일정으로 이틀 휴가를 사용합니다.', 'approved', 3),
      (pending_date, pending_date, 1, '개인 일정으로 하루 휴가를 신청합니다.', 'pending', 2),
      (draft_date, draft_date, 1, '개인 용무 일정이 확정되면 신청할 예정입니다.', 'draft', 1)
    ) AS fixtures(starts_on, ends_on, days, reason, status, version)
  LOOP
    INSERT INTO public.approval_documents (kind, author_id, department_id, approver_id, status, version)
    VALUES ('leave', staff_id, demo_department_id,
      CASE WHEN sample.version > 1 THEN manager_id END, sample.status, sample.version)
    RETURNING id INTO approval_id;

    INSERT INTO public.leave_requests (document_id, starts_on, ends_on, days, reason)
    VALUES (approval_id, sample.starts_on, sample.ends_on, sample.days, sample.reason);

    INSERT INTO public.approval_events (document_id, version, actor_id, action, previous_status, next_status, changes)
    SELECT approval_id, event.version, event.actor_id, event.action, event.previous_status, event.next_status, event.changes
    FROM (VALUES
      (1, staff_id, 'create', NULL, 'draft', jsonb_build_object('demoBatch', sample_batch,
        'startsOn', sample.starts_on, 'endsOn', sample.ends_on, 'days', sample.days, 'reason', sample.reason)),
      (2, staff_id, 'submit', 'draft', 'pending', jsonb_build_object(
        'approverId', manager_id, 'departmentId', demo_department_id)),
      (3, manager_id, 'approve', 'pending', 'approved', jsonb_build_object('daysDeducted', sample.days))
    ) AS event(version, actor_id, action, previous_status, next_status, changes)
    WHERE event.version <= sample.version;

    IF sample.status = 'approved' THEN
      UPDATE public.leave_balances AS balance SET days = balance.days - sample.days
      WHERE balance.employee_id = staff_id;
      INSERT INTO public.leave_ledger (employee_id, document_id, actor_id, kind, delta)
      VALUES (staff_id, approval_id, manager_id, 'approve', -sample.days);
    END IF;
  END LOOP;

  INSERT INTO public.notices (author_id, department_id, title, body)
  VALUES
    (buyer_id, NULL, '비품 신청 전 공용 재고 확인', '케이블과 어댑터는 회의실 공용 서랍에서 먼저 확인해 주세요. 재고가 부족하면 수량과 필요일을 적어 구매를 신청해 주세요.'),
    (buyer_id, demo_department_id, '팀 일정 공유 안내', '승인된 휴가는 팀 휴가 일정에 표시됩니다. 외부 회의나 인수인계 일정은 휴가 신청 전에 팀원과 공유해 주세요.'),
    (buyer_id, NULL, '사내 장비 구매 처리 절차', '팀장 결재가 완료된 신청은 구매 담당자가 처리합니다. 실제 구매 금액과 구매일은 신청서 상세와 처리 이력에서 확인할 수 있습니다.');

  RAISE NOTICE '데모 예시 추가 완료 · 구매 6건 · 휴가 3건 · 공지 3건';
END
$demo$;

COMMIT;
