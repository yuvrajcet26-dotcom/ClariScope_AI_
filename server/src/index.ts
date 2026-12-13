import { SERVER_CONFIG } from './config.js';
import { createApp } from './app.js';
import { getDb } from './db/database.js';

const db = getDb();
const app = createApp(db);

app.listen(SERVER_CONFIG.port, () => {
  console.log(`ClariScope AI Backend listening on http://localhost:${SERVER_CONFIG.port}`);
});
