BEGIN;

INSERT INTO public.hr_client_employees (
  client_id, employee_number, first_name, last_name, work_email,
  department, job_title, employment_type, employment_status,
  hire_date, work_location, manager_name
)
SELECT demo.id, sample.employee_number, sample.first_name, sample.last_name, sample.work_email,
       sample.department, sample.job_title, sample.employment_type, sample.employment_status,
       sample.hire_date, sample.work_location, sample.manager_name
FROM public.hr_clients demo
CROSS JOIN (
  VALUES
    ('DEMO-1001','Alex','Morgan','alex.morgan@example.com','Operations','Operations Manager','regular','active',date '2023-04-03','New York','Taylor Brooks'),
    ('DEMO-1002','Jamie','Rivera','jamie.rivera@example.com','People','People Coordinator','regular','active',date '2024-02-12','Remote','Alex Morgan'),
    ('DEMO-1003','Casey','Santos','casey.santos@example.com','Finance','Payroll Specialist','part_time','onboarding',date '2026-12-01','New York','Taylor Brooks')
) AS sample(employee_number,first_name,last_name,work_email,department,job_title,employment_type,employment_status,hire_date,work_location,manager_name)
WHERE demo.is_demo IS TRUE
  AND NOT EXISTS (
    SELECT 1 FROM public.hr_client_employees existing
    WHERE existing.client_id=demo.id AND existing.employee_number=sample.employee_number
  );

INSERT INTO public.hr_client_tasks (
  client_id, phase, title, description, status, priority, due_date, visible_to_client, sort_order
)
SELECT demo.id, sample.phase, sample.title, sample.description, sample.status, sample.priority,
       current_date + sample.days_from_now, true, sample.sort_order
FROM public.hr_clients demo
CROSS JOIN (
  VALUES
    ('ongoing','DEMO · Confirm next payroll inputs','Example client action: review approved changes and confirm payroll input information.','in_progress','high',5,10),
    ('compliance','DEMO · Review employee handbook acknowledgement','Example client action: review the current handbook and confirm employee acknowledgement completion.','not_started','normal',14,20),
    ('ongoing','DEMO · Schedule quarterly HR service review','Example client action: coordinate the next service delivery review with your HR representative.','not_started','normal',30,30)
) AS sample(phase,title,description,status,priority,days_from_now,sort_order)
WHERE demo.is_demo IS TRUE
  AND NOT EXISTS (
    SELECT 1 FROM public.hr_client_tasks existing
    WHERE existing.client_id=demo.id AND existing.title=sample.title
  );

COMMIT;
