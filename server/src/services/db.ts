import knex from 'knex'

const db = knex({
  client: 'mysql2',
  connection: {
    host:     process.env.DB_HOST     ?? 'localhost',
    port:     Number(process.env.DB_PORT ?? 3306),
    database: process.env.DB_NAME     ?? 'emportal',
    user:     process.env.DB_USER     ?? 'root',
    password: process.env.DB_PASSWORD ?? '',
  },
  pool: { min: 2, max: 10 },
})

export default db
