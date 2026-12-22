-- =====================================================================
-- CarryBee Express Ltd. - Data Analyst Technical Assessment
-- Step 1: Create tables and import the four Excel files (saved as CSV)
-- Database: PostgreSQL 16
-- =====================================================================

DROP TABLE IF EXISTS order_logs, orders, customers, delivery_men;

CREATE TABLE customers (
    id       INT PRIMARY KEY,
    name     VARCHAR(50),
    address  VARCHAR(200)              -- format: Area, Zone, City
);

CREATE TABLE delivery_men (
    id            INT PRIMARY KEY,
    name          VARCHAR(50),
    working_area  VARCHAR(50),
    joining_date  TIMESTAMP
);

CREATE TABLE orders (
    order_id             BIGINT PRIMARY KEY,
    order_status         VARCHAR(20),   -- Delivery / Return / Lost
    customer_id          INT REFERENCES customers(id),
    delivery_man_id      INT REFERENCES delivery_men(id),
    pickup_city          VARCHAR(50),
    delivery_city        VARCHAR(50),
    order_pickup_date    TIMESTAMP,
    order_delivery_date  TIMESTAMP
);

CREATE TABLE order_logs (
    id                 BIGINT PRIMARY KEY,
    order_id           BIGINT REFERENCES orders(order_id),
    current_status     VARCHAR(40),
    description        TEXT,
    city               VARCHAR(50),
    log_creation_time  TIMESTAMP,
    log_update_time    TIMESTAMP
);

-- Import (psql). Run from the repository root so the data/ paths resolve.
\copy customers    FROM 'data/customers.csv'    WITH (FORMAT csv, HEADER true);
\copy delivery_men FROM 'data/delivery_men.csv' WITH (FORMAT csv, HEADER true);
\copy orders       FROM 'data/orders.csv'       WITH (FORMAT csv, HEADER true);
\copy order_logs   FROM 'data/order_logs.csv'   WITH (FORMAT csv, HEADER true);

-- Data-quality checks (duplicates and missing values)
SELECT 'orders' AS tbl, COUNT(*) AS total_rows, COUNT(DISTINCT order_id) AS distinct_ids,
       COUNT(*) - COUNT(order_delivery_date) AS missing_delivery_date
FROM orders
UNION ALL
SELECT 'order_logs', COUNT(*), COUNT(DISTINCT id), COUNT(*) - COUNT(log_creation_time) FROM order_logs
UNION ALL
SELECT 'customers', COUNT(*), COUNT(DISTINCT id), COUNT(*) - COUNT(address) FROM customers
UNION ALL
SELECT 'delivery_men', COUNT(*), COUNT(DISTINCT id), COUNT(*) - COUNT(joining_date) FROM delivery_men;
