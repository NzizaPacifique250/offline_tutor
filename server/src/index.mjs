import { Pool } from 'pg';
import { createApp } from './app.mjs';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const port = Number(process.env.PORT ?? 3001);
const app = createApp(pool);
app.set('logger', console);
app.listen(port, '0.0.0.0', () => console.log(`Clevo API listening on ${port}`));
