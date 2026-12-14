// src/server.js   run: node src/server.js
const app = require('./app');
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Portfolio API on http://localhost:${PORT}`))