import { createApp } from '../server/src/app.js';
import { getDb } from '../server/src/db/database.js';

const app = createApp(getDb());

export default app;
