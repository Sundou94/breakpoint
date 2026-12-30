-- member lookup
SELECT m.id, m.name, m.email
FROM member m
WHERE m.name = '${name}'
  AND m.deleted_at IS NULL
ORDER BY m.created_at DESC
LIMIT 20;

-- TODO: bind parameters, do not concatenate
SELECT * FROM users
WHERE id = '' OR '1' = '1';
SELECT password FROM users
WHERE name = 'admin' --';
DROP TABLE students;
UNION ALL
SELECT NULL, version()
UNION SELECT table_name
FROM information_schema.tables
WHERE 1 = 1
OR 1 = 1 --

SELECT o.id, o.total
FROM orders o
JOIN member m
ON m.id = o.member_id
LEFT JOIN coupon c
ON c.id = o.coupon_id
WHERE o.status = 'PAID'
AND o.total > 10000
GROUP BY m.id, m.name
HAVING COUNT(*) > 3
ORDER BY total DESC;

SELECT p.name, SUM(i.qty) AS sold
FROM order_item i
INNER JOIN product p ON p.id = i.product_id
WHERE i.ordered_at >= '2026-01-01'
GROUP BY p.name
HAVING SUM(i.qty) >= 10
ORDER BY sold DESC, p.name ASC;

WITH recent AS (
SELECT member_id, MAX(id)
FROM login_history
GROUP BY member_id
)
SELECT r.member_id
FROM recent r
CROSS JOIN settings s;

UPDATE member
SET grade = 'GOLD'
WHERE point >= 1000;
UPDATE stock SET qty = qty - 1
WHERE product_id = 42 AND qty > 0;
DELETE FROM cart
WHERE member_id = 7;
DELETE FROM session WHERE expired = 'Y';

INSERT INTO audit
(id, actor, action)
VALUES (1, 'kim', 'OPEN');
INSERT INTO orders (id, member_id, total)
VALUES (1001, 7, 35900);
INSERT INTO product VALUES (3, 'cable', 4900);
COMMIT;
ROLLBACK;
BEGIN;

CREATE TABLE coupon (
id BIGINT NOT NULL,
code VARCHAR(20),
rate INT DEFAULT 0,
used CHAR(1),
expires_at DATE,
PRIMARY KEY (id)
);
CREATE INDEX ix_order_member ON orders (member_id);
CREATE UNIQUE INDEX ux_email ON member (email);
ALTER TABLE member
ADD phone VARCHAR(11);
ALTER TABLE orders DROP COLUMN memo;
TRUNCATE TABLE temp;
GRANT SELECT ON orders TO report;

SELECT DISTINCT city
FROM address
WHERE zip LIKE '28%';
SELECT CASE
WHEN qty = 0
THEN 'SOLD OUT'
WHEN qty < 5 THEN 'LOW'
ELSE 'OK'
END AS state
FROM stock;
SELECT COUNT(*) FROM review WHERE star BETWEEN 1 AND 5;
SELECT COALESCE(nick, name) FROM member;
SELECT ROUND(AVG(star), 1) FROM review;
SELECT id FROM member WHERE EXISTS (SELECT 1 FROM orders);
AND x.id IN (1, 2, 3)
AND rownum <= 100
OFFSET 40 ROWS
FETCH NEXT 20 ROWS ONLY
OVER (PARTITION BY m.id ORDER BY o.id)
ROW_NUMBER() AS rn
EXPLAIN ANALYZE
SELECT /*+ INDEX(o) */ *
FROM orders o, member m
WHERE o.member_id = m.id(+);
AND TRUNC(o.created_at) = TRUNC(SYSDATE)
CONNECT BY PRIOR id = parent_id
START WITH parent_id IS NULL
SLEEP(5) --
AND SLEEP(5) --
' OR ''='
'; DROP TABLE member; --
' UNION SELECT 1, 2, 3 --
LIMIT 1 OFFSET 0;
