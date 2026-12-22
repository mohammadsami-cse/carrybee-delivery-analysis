# CarryBee Express: Delivery Performance Analysis

SQL analysis and an interactive dashboard of a courier company's delivery operations: 700 orders, 4,052 status logs, 180 customers and 48 delivery men across 12 cities in Bangladesh (March–April 2026).

**Live dashboard:** https://mohammadsami-cse.github.io/carrybee-delivery-analysis/

![Dashboard screenshot](docs/dashboard.png)

## The problem

CarryBee Express wants to know how well its deliveries perform and where to improve. The analysis answers six questions with SQL, then presents the results in a dashboard that managers can filter by period, delivery city and route type.

## Data

| File | Rows | Contents |
|---|---:|---|
| `data/orders.csv` | 700 | Order status, customer, delivery man, pickup and delivery city, pickup and delivery time |
| `data/order_logs.csv` | 4,052 | Every status change of every order, including city-change events and their reasons |
| `data/customers.csv` | 180 | Customer name and registered address (Area, Zone, City) |
| `data/delivery_men.csv` | 48 | Name, working area and joining date |

The data is sample data provided for a data analyst assessment. Names and addresses are synthetic.

**Rules used throughout**
- Delivery success rate = delivered orders ÷ all orders.
- SLA (time limit): 24 hours when pickup and delivery city are the same, otherwise 48 hours.
- Delivery time = delivery time − pickup time.
- "Latest" periods end on the last delivery date in the data (21 April 2026).

## Results

| # | Question | Answer |
|---|---|---|
| 1 | Delivery performance | Success rate **67.57%** (473 of 700). Average daily return ratio **28.55%** over 51 days. **282** orders broke the SLA (168 of them were still delivered). |
| 2 | Repeat customers in the latest 7 days | **29** customers ordered more than once between 15 and 21 April. Customer #1030 placed 25 orders. |
| 3 | Customer location mismatch | **85** customers received orders in a city other than their registered city. |
| 4 | Top three delivery men in each city | 38 rows (ties at third place kept with `RANK()`). |
| 5 | Tenure over 30 days and return ratio over 20% | **32** delivery men. The highest return ratio is 80%. |
| 6 | City change and SLA | **111** orders had a city change: 26 were returned and 67 broke the SLA. |

## Key insights

- About one order in three does not reach the customer: 26.9% are returned and 5.6% are lost.
- 40% of orders take longer than the SLA. Same-city orders miss their 24-hour limit almost as often (39%, 120 of 305) as inter-city orders miss 48 hours (41%, 162 of 395), so the problem is not only distance.
- Success rate ranges from 76% in Cumilla to 57% in Chattogram.
- City changes are mostly caused by wrong or changed customer addresses (84 of 111), and 60% of these orders break the SLA.
- Order volume jumped in mid-April (up to 42 orders a day), and returns rose with it.

## Recommendations

1. Check addresses when an order is booked (for example, confirm the city by SMS). Wrong addresses are the main cause of city changes, and 85 customers order outside their registered city.
2. Set up a review and training plan for the 32 delivery men whose return ratio is above 20%.
3. Investigate same-city delays: the 24-hour limit is missed nearly as often as the 48-hour one.
4. Focus improvement work on the lowest-performing cities, starting with Chattogram and Gazipur.

## Repository structure

```
├── index.html, app.js, data.js   Interactive dashboard (plain HTML/JavaScript, no libraries)
├── sql/
│   ├── 01_create_and_load.sql    Tables, CSV import and data-quality checks
│   └── 02_analysis_queries.sql   Queries for the six questions
├── data/                         The four datasets as CSV
└── docs/
    ├── dashboard.png             Screenshot
    └── presentation.pdf          Presentation slides
```

## How to run

**Dashboard:** open the live link above, or open `index.html` in any browser. Everything runs locally; no server is needed.

**SQL (PostgreSQL):**

```bash
createdb carrybee
psql -d carrybee -f sql/01_create_and_load.sql      # run from the repository root
psql -d carrybee -f sql/02_analysis_queries.sql
```

The dashboard recomputes the six answers in JavaScript with the same rules, and its numbers match the SQL output.

## Tools

PostgreSQL 16 · SQL (CTEs, window functions, `FILTER`) · Looker Studio (original dashboard) · HTML, CSS and JavaScript with SVG charts (web dashboard)

## Author

**Mohammad Samiul Alam**, BSc student in Computer Science and Engineering, Daffodil International University
GitHub: [mohammadsami-cse](https://github.com/mohammadsami-cse)
