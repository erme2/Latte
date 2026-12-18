-- migrate:up
CREATE TABLE {{prefix}}notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title VARCHAR(100) NOT NULL
);

INSERT INTO {{prefix}}notes (id, title) VALUES (1, 'Browser test note');

-- migrate:down
DROP TABLE {{prefix}}notes;
