-- Never change this file after it has run. A change is a new file: V2__what_it_does.sql

create table users (
	id            varchar(128) not null primary key, -- the ID at Firebase
	created_at    timestamp(6) with time zone not null,
	signed_out_at timestamp(6) with time zone
);

create table folders (
	id         varchar(36)  not null primary key,
	user_id    varchar(128) not null,
	parent_id  varchar(36),
	name       varchar(255) not null,
	version    bigint not null,
	created_at timestamp(6) with time zone not null,
	updated_at timestamp(6) with time zone not null,
	constraint folders_user_fk foreign key (user_id) references users (id),
	-- Lets a link ask for a folder together with its owner.
	constraint folders_id_user_uq unique (id, user_id),
	-- A folder can only be inside a folder of the same person.
	constraint folders_parent_fk foreign key (parent_id, user_id) references folders (id, user_id)
);

create table notes (
	id         varchar(36)  not null primary key,
	user_id    varchar(128) not null,
	folder_id  varchar(36),
	title      varchar(500),
	content    text,
	pinned     boolean not null,
	version    bigint not null,
	created_at timestamp(6) with time zone not null,
	updated_at timestamp(6) with time zone not null,
	constraint notes_user_fk foreign key (user_id) references users (id),
	-- A note can only be in a folder of the same person.
	constraint notes_folder_fk foreign key (folder_id, user_id) references folders (id, user_id)
);

create index folders_user on folders (user_id);
create index folders_parent on folders (parent_id);
create index notes_user_updated on notes (user_id, updated_at, id);
create index notes_folder on notes (folder_id);

-- The account of the running API can read and write rows, and nothing else. A new table
-- needs a line like this in its own migration.
grant usage on schema scribe to scribe_api;
grant select, insert, update, delete on users, folders, notes to scribe_api;
