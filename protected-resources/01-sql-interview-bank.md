# Module 01 — SQL Interview Question Bank (CodingPlaza)

> **Starter Protected Resource** — Replace this file with your full PDF/ZIP/guide anytime (keep the same filename, or update `config/product.js`).

## High-Frequency FAANG SQL Patterns

### 1. Second Highest / Nth Highest Salary per Department
```sql
WITH ranked AS (
  SELECT
    department_id,
    employee_name,
    salary,
    DENSE_RANK() OVER (PARTITION BY department_id ORDER BY salary DESC) AS rnk
  FROM employees
)
SELECT department_id, employee_name, salary
FROM ranked
WHERE rnk = 2;
```
**Interview Tip:** Always clarify `RANK()` vs `DENSE_RANK()` vs `ROW_NUMBER()` and how ties should be handled.

### 2. 7-Day Rolling Active Users
```sql
SELECT
  activity_date,
  COUNT(DISTINCT user_id) AS dau,
  ROUND(AVG(COUNT(DISTINCT user_id)) OVER (
    ORDER BY activity_date
    ROWS BETWEEN 6 PRECEDING AND CURRENT ROW
  ), 2) AS avg_7d_dau
FROM user_activity
GROUP BY activity_date
ORDER BY activity_date;
```

### 3. Month-over-Month Retention Cohort
```sql
WITH first_seen AS (
  SELECT user_id, DATE_TRUNC('month', MIN(event_date)) AS cohort_month
  FROM events
  GROUP BY user_id
),
activity AS (
  SELECT
    f.cohort_month,
    DATE_TRUNC('month', e.event_date) AS active_month,
    COUNT(DISTINCT e.user_id) AS active_users
  FROM events e
  JOIN first_seen f ON e.user_id = f.user_id
  GROUP BY 1, 2
)
SELECT cohort_month, active_month, active_users
FROM activity
ORDER BY cohort_month, active_month;
```

---
*CodingPlaza (@codingplaza1) • FAANG Data Analyst Interview Prep Kit*
