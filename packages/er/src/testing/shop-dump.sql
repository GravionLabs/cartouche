--
-- PostgreSQL database dump, made by hand for the tests of the reader of SQL
--

\restrict a1b2c3

SET statement_timeout = 0;
SET client_encoding = 'UTF8';
SELECT pg_catalog.set_config('search_path', '', false);
SET default_tablespace = '';

CREATE TABLE public.addresses (
    id bigint NOT NULL,
    customer_id bigint NOT NULL,
    street text NOT NULL,
    city text
);

ALTER TABLE public.addresses OWNER TO shop;

CREATE TABLE public.categories (
    id integer NOT NULL,
    name character varying(80) NOT NULL,
    parent_id integer
);

CREATE TABLE public.customers (
    id bigint NOT NULL,
    email text NOT NULL,
    nickname text,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

COMMENT ON TABLE public.customers IS 'Who has ordered; the ''account'' of a person.';

COMMENT ON COLUMN public.customers.email IS 'Where the invoice goes.';

CREATE SEQUENCE public.customers_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.customers_id_seq OWNED BY public.customers.id;

CREATE TABLE public.order_lines (
    order_id bigint NOT NULL,
    product_id bigint NOT NULL,
    quantity integer NOT NULL,
    CONSTRAINT order_lines_quantity_check CHECK ((quantity > 0))
);

CREATE TABLE public.orders (
    id bigint NOT NULL,
    customer_id bigint NOT NULL,
    address_id bigint,
    state text DEFAULT 'open'::text NOT NULL
);

CREATE TABLE public.products (
    id bigint NOT NULL,
    category_id integer,
    sku text NOT NULL,
    price numeric(10,2) NOT NULL
);

ALTER TABLE public.orders ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.orders_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

ALTER TABLE ONLY public.customers ALTER COLUMN id SET DEFAULT nextval('public.customers_id_seq'::regclass);

COPY public.addresses (id, customer_id, street, city) FROM stdin;
1	1	12 O'Connell Street	\N
2	2	secret-row ; CREATE TABLE public.leaked (x int);	Bern
\.

COPY public.categories (id, name, parent_id) FROM stdin;
1	secret-row "Books	\N
2	/* secret-row	1
\.

COPY public.customers (id, email, nickname, created_at) FROM stdin;
1	secret-row@example.com	$$	2026-01-01 00:00:00
2	other@example.com	\\.	2026-01-02 00:00:00
\.

COPY public.order_lines (order_id, product_id, quantity) FROM stdin;
1	1	2
\.

COPY public.orders (id, customer_id, address_id, state) FROM stdin;
1	1	1	secret-row ')
\.

COPY public.products (id, category_id, sku, price) FROM stdin;
1	1	secret-row-`[	9.90
\.

SELECT pg_catalog.setval('public.customers_id_seq', 2, true);

ALTER TABLE ONLY public.addresses
    ADD CONSTRAINT addresses_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_name_key UNIQUE (name);

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.order_lines
    ADD CONSTRAINT order_lines_pkey PRIMARY KEY (order_id, product_id);

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);

CREATE UNIQUE INDEX customers_email_idx ON public.customers USING btree (email);

CREATE UNIQUE INDEX customers_nickname_idx ON public.customers USING btree (lower(nickname));

CREATE INDEX orders_customer_idx ON public.orders USING btree (customer_id);

CREATE UNIQUE INDEX products_sku_idx ON public.products USING btree (sku);

ALTER TABLE ONLY public.addresses
    ADD CONSTRAINT addresses_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.categories(id);

ALTER TABLE ONLY public.order_lines
    ADD CONSTRAINT order_lines_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);

ALTER TABLE ONLY public.order_lines
    ADD CONSTRAINT order_lines_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_address_id_fkey FOREIGN KEY (address_id) REFERENCES public.addresses(id);

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id);

\unrestrict a1b2c3
