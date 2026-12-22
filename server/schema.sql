CREATE TABLE IF NOT EXISTS shop (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  name text NOT NULL DEFAULT 'Flora',
  address text NOT NULL DEFAULT '',
  contact text NOT NULL DEFAULT '',
  accepting boolean NOT NULL DEFAULT true,
  bot_offset bigint NOT NULL DEFAULT 0
);
INSERT INTO shop DEFAULT VALUES ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS sessions (
  hash text PRIMARY KEY,
  expires timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS customers (
  id serial PRIMARY KEY,
  name text NOT NULL,
  phone text UNIQUE NOT NULL,
  notes text NOT NULL DEFAULT '',
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS products (
  id serial PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price integer NOT NULL CHECK(price > 0),
  stock integer NOT NULL CHECK(stock >= 0),
  photo text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS orders (
  id serial PRIMARY KEY,
  customer_id integer REFERENCES customers NOT NULL,
  source text NOT NULL CHECK(source IN ('shop','telegram','phone','web')),
  status text NOT NULL DEFAULT 'new' CHECK(status IN ('new','making','ready','shipping','done','cancelled')),
  paid boolean NOT NULL DEFAULT false,
  paid_at timestamptz,
  delivery boolean NOT NULL,
  address text NOT NULL DEFAULT '',
  scheduled timestamp,
  notes text NOT NULL DEFAULT '',
  total integer NOT NULL CHECK(total > 0),
  chat_id bigint,
  created_at timestamptz DEFAULT now() NOT NULL,
  version integer NOT NULL DEFAULT 1,
  request_id uuid UNIQUE
);
CREATE INDEX IF NOT EXISTS customer_orders ON orders(customer_id);
CREATE TABLE IF NOT EXISTS order_items (
  order_id integer REFERENCES orders NOT NULL,
  product_id integer REFERENCES products NOT NULL,
  name text NOT NULL,
  price integer NOT NULL,
  photo text NOT NULL,
  qty integer NOT NULL CHECK(qty > 0),
  PRIMARY KEY(order_id, product_id)
);
CREATE TABLE IF NOT EXISTS events (
  id serial PRIMARY KEY,
  order_id integer REFERENCES orders NOT NULL,
  label text NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS order_events ON events(order_id);
CREATE TABLE IF NOT EXISTS conversations (
  chat_id bigint PRIMARY KEY,
  state jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS outbox (
  id serial PRIMARY KEY,
  payload jsonb NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS print_jobs (
 id serial PRIMARY KEY, data jsonb NOT NULL, revision integer NOT NULL DEFAULT 1,
 history jsonb NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS print_files (
 id serial PRIMARY KEY, job integer REFERENCES print_jobs NOT NULL,
 name text NOT NULL, content bytea NOT NULL
);

-- A different Telegram bot must never inherit chats or pending messages.
CREATE TABLE IF NOT EXISTS print_bots (
  bot_id bigint PRIMARY KEY, bot_offset bigint NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS print_conversations (
  bot_id bigint NOT NULL, chat_id bigint NOT NULL, state jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(bot_id, chat_id)
);
CREATE TABLE IF NOT EXISTS print_job_chats (
  job integer PRIMARY KEY REFERENCES print_jobs, bot_id bigint NOT NULL, chat_id bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS print_chat_orders ON print_job_chats(bot_id, chat_id, job);
CREATE TABLE IF NOT EXISTS print_outbox (
  id serial PRIMARY KEY, bot_id bigint NOT NULL, chat_id bigint NOT NULL,
  message text NOT NULL, keyboard jsonb, attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS print_pending ON print_outbox(bot_id, chat_id, id);
