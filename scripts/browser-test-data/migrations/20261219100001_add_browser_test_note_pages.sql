-- migrate:up
-- Fifteen more notes, so the list spans two pages at the test's page size (ui.list.page_size = 10).
INSERT INTO {{prefix}}notes (id, title) VALUES
  (2, 'Note 02'), (3, 'Note 03'), (4, 'Note 04'), (5, 'Note 05'), (6, 'Note 06'),
  (7, 'Note 07'), (8, 'Note 08'), (9, 'Note 09'), (10, 'Note 10'), (11, 'Note 11'),
  (12, 'Note 12'), (13, 'Note 13'), (14, 'Note 14'), (15, 'Note 15'), (16, 'Note 16');

-- migrate:down
DELETE FROM {{prefix}}notes WHERE id BETWEEN 2 AND 16;
