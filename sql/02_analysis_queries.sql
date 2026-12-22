-- =====================================================================
-- CarryBee Express Ltd. - Task 1: SQL Analysis (PostgreSQL 16)
-- Reference date for "latest" calculations = MAX(order_delivery_date)
-- SLA rule: 24 h if pickup_city = delivery_city, otherwise 48 h
-- Delivery time / order aging = order_delivery_date - order_pickup_date
-- =====================================================================


-- ---------------------------------------------------------------------
-- Q1. Delivery Performance Analysis
-- ---------------------------------------------------------------------

-- Q1(a) Overall delivery success rate
SELECT
    COUNT(*)                                                    AS total_orders,
    COUNT(*) FILTER (WHERE order_status = 'Delivery')           AS delivered_orders,
    ROUND(100.0 * COUNT(*) FILTER (WHERE order_status = 'Delivery')
          / COUNT(*), 2)                                        AS delivery_success_rate_pct
FROM orders;

-- Q1(b) Average daily return ratio
-- (return ratio for each delivery date first, then the average of those ratios)
WITH daily AS (
    SELECT
        order_delivery_date::date                               AS delivery_date,
        COUNT(*)                                                AS total_orders,
        COUNT(*) FILTER (WHERE order_status = 'Return')         AS returned_orders,
        COUNT(*) FILTER (WHERE order_status = 'Return')::numeric
            / COUNT(*)                                          AS daily_return_ratio
    FROM orders
    GROUP BY order_delivery_date::date
)
SELECT
    COUNT(*)                                    AS delivery_days,
    ROUND(100 * AVG(daily_return_ratio), 2)     AS avg_daily_return_ratio_pct
FROM daily;

-- Q1(c) Number of orders that exceeded the allowed delivery time (SLA)
WITH sla AS (
    SELECT
        order_id,
        order_status,
        EXTRACT(EPOCH FROM (order_delivery_date - order_pickup_date)) / 3600.0 AS delivery_hours,
        CASE WHEN pickup_city = delivery_city THEN 24 ELSE 48 END              AS allowed_hours
    FROM orders
)
SELECT
    COUNT(*) FILTER (WHERE delivery_hours > allowed_hours)                       AS sla_breached_all_orders,
    COUNT(*) FILTER (WHERE delivery_hours > allowed_hours
                       AND order_status = 'Delivery')                            AS sla_breached_delivered_only
FROM sla;


-- ---------------------------------------------------------------------
-- Q2. Repeat Customer Analysis (latest seven-day period)
-- Period = the 7 calendar days ending on the date of MAX(order_delivery_date)
-- ---------------------------------------------------------------------
WITH ref AS (
    SELECT MAX(order_delivery_date)::date AS ref_date FROM orders
),
last7 AS (
    SELECT o.customer_id, COUNT(*) AS order_count
    FROM orders o, ref
    WHERE o.order_delivery_date::date BETWEEN ref.ref_date - 6 AND ref.ref_date
    GROUP BY o.customer_id
    HAVING COUNT(*) > 1
)
SELECT
    customer_id,
    order_count,
    COUNT(*) OVER ()  AS total_repeat_customers
FROM last7
ORDER BY order_count DESC, customer_id;


-- ---------------------------------------------------------------------
-- Q3. Customer Location Mismatch
-- Registered city = last part of the address "Area, Zone, City"
-- A customer is shown once. If he/she used several mismatched cities,
-- they are listed together.
-- ---------------------------------------------------------------------
WITH cust AS (
    SELECT id AS customer_id,
           TRIM(SPLIT_PART(address, ',', 3)) AS registered_city
    FROM customers
)
SELECT
    c.customer_id,
    c.registered_city,
    STRING_AGG(DISTINCT o.delivery_city, ', ' ORDER BY o.delivery_city) AS delivery_city
FROM cust c
JOIN orders o ON o.customer_id = c.customer_id
WHERE TRIM(o.delivery_city) <> c.registered_city
GROUP BY c.customer_id, c.registered_city
ORDER BY c.customer_id;

-- Number of distinct mismatched customers
WITH cust AS (
    SELECT id AS customer_id, TRIM(SPLIT_PART(address, ',', 3)) AS registered_city
    FROM customers
)
SELECT COUNT(DISTINCT c.customer_id) AS mismatched_customers
FROM cust c
JOIN orders o ON o.customer_id = c.customer_id
WHERE TRIM(o.delivery_city) <> c.registered_city;


-- ---------------------------------------------------------------------
-- Q4. Top three delivery men in each delivery city (successful deliveries)
-- RANK() keeps every delivery man tied at the third position
-- ---------------------------------------------------------------------
WITH delivered AS (
    SELECT o.delivery_city,
           o.delivery_man_id,
           d.name AS delivery_man_name,
           COUNT(*) AS delivered_orders
    FROM orders o
    JOIN delivery_men d ON d.id = o.delivery_man_id
    WHERE o.order_status = 'Delivery'
    GROUP BY o.delivery_city, o.delivery_man_id, d.name
),
ranked AS (
    SELECT *,
           RANK() OVER (PARTITION BY delivery_city ORDER BY delivered_orders DESC) AS rnk
    FROM delivered
)
SELECT delivery_city, delivery_man_id, delivery_man_name, delivered_orders, rnk
FROM ranked
WHERE rnk <= 3
ORDER BY delivery_city, rnk, delivery_man_id;


-- ---------------------------------------------------------------------
-- Q5. Delivery men with tenure > 30 days AND return ratio > 20%
-- Tenure = MAX(order_delivery_date) - joining_date (in days)
-- ---------------------------------------------------------------------
WITH ref AS (
    SELECT MAX(order_delivery_date) AS ref_ts FROM orders
),
perf AS (
    SELECT d.id,
           d.name,
           d.working_area,
           (ref.ref_ts::date - d.joining_date::date)              AS tenure_days,
           COUNT(o.order_id)                                      AS total_orders,
           COUNT(o.order_id) FILTER (WHERE o.order_status = 'Return') AS returned_orders
    FROM delivery_men d
    CROSS JOIN ref
    LEFT JOIN orders o ON o.delivery_man_id = d.id
    GROUP BY d.id, d.name, d.working_area, ref.ref_ts, d.joining_date
)
SELECT id               AS delivery_man_id,
       name,
       working_area,
       tenure_days,
       total_orders,
       returned_orders,
       ROUND(100.0 * returned_orders / NULLIF(total_orders, 0), 2) AS return_ratio_pct
FROM perf
WHERE tenure_days > 30
  AND 100.0 * returned_orders / NULLIF(total_orders, 0) > 20
ORDER BY return_ratio_pct DESC, delivery_man_id;


-- ---------------------------------------------------------------------
-- Q6. City Change and SLA Analysis
-- City Change event = log whose description contains 'City Change'
-- Reason = text after 'Reason: '
-- SLA uses the final pickup and delivery cities stored in orders
-- ---------------------------------------------------------------------
WITH city_change AS (
    SELECT DISTINCT ON (order_id)
           order_id,
           TRIM(TRAILING '.' FROM SPLIT_PART(description, 'Reason: ', 2)) AS city_change_reason
    FROM order_logs
    WHERE description ILIKE '%City Change%'
    ORDER BY order_id, log_creation_time
),
detail AS (
    SELECT o.order_id,
           cc.city_change_reason,
           o.order_status                                                     AS final_order_status,
           ROUND(EXTRACT(EPOCH FROM (o.order_delivery_date - o.order_pickup_date)) / 3600.0, 2)
                                                                              AS order_aging_hours,
           CASE WHEN o.pickup_city = o.delivery_city THEN 24 ELSE 48 END      AS allowed_hours
    FROM city_change cc
    JOIN orders o ON o.order_id = cc.order_id
)
SELECT order_id,
       city_change_reason,
       final_order_status,
       order_aging_hours,
       allowed_hours,
       CASE WHEN order_aging_hours > allowed_hours THEN 'Yes' ELSE 'No' END AS sla_breached
FROM detail
ORDER BY order_id;

-- Q6 summary: how many City Change orders were returned
WITH city_change AS (
    SELECT DISTINCT order_id FROM order_logs WHERE description ILIKE '%City Change%'
)
SELECT COUNT(*)                                              AS city_change_orders,
       COUNT(*) FILTER (WHERE o.order_status = 'Return')     AS returned_orders,
       COUNT(*) FILTER (WHERE EXTRACT(EPOCH FROM (o.order_delivery_date - o.order_pickup_date)) / 3600.0
                              > CASE WHEN o.pickup_city = o.delivery_city THEN 24 ELSE 48 END) AS sla_breached
FROM city_change cc
JOIN orders o ON o.order_id = cc.order_id;
