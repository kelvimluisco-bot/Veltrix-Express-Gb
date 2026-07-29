const app = require('./app');

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Veltrix Express rodando em http://localhost:${PORT}`);
});
